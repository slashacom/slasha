use bollard::Docker;
use serde_json::{Value, json};
use slasha_db::app::AppVisibility;

use super::{ProxyError, container::exec_in_proxy, error::ProxyResult};
use crate::state::Env;

pub const RELOAD_SCRIPT: &str = r#"f=$(mktemp) && cat > "$f" && caddy reload --config "$f" --address localhost:2019; s=$?; rm -f "$f"; exit $s"#;

/// Client for interacting with the Caddy admin API.
#[derive(Default, Clone)]
pub struct CaddyClient;

/// Represents a backend upstream destination for proxying.
#[derive(Debug, Clone)]
pub struct Upstream {
    pub host: String,
    pub port: u16,
}

/// Represents a route mapping a domain to its backend upstreams.
#[derive(Debug)]
pub struct RouteEntry {
    pub domain: String,
    pub upstreams: Vec<Upstream>,
    pub tls_root_ca: Option<String>,
    pub tls_server_name: Option<String>,
    pub visibility: slasha_db::app::AppVisibility,
}

impl CaddyClient {
    /// Builds a JSON configuration for Caddy routes based on the provided route entries.
    ///
    /// # Arguments
    ///
    /// * `routes` - List of route entries to configure ([`RouteEntry`]).
    /// * `self_signed_domains` - List of domains requiring self-signed TLS.
    /// * `env` - Current application environment ([`Env`]).
    ///
    /// # Returns
    ///
    /// The generated Caddy configuration JSON.
    pub fn build_routes_config(
        routes: &[RouteEntry],
        self_signed_domains: &[String],
        env: Env,
        slasha_upstream: &str,
    ) -> Value {
        let security_headers = Self::security_headers(env);

        let caddy_routes: Vec<Value> = routes
            .iter()
            .map(|entry| {
                let upstream_objects: Vec<Value> = entry
                    .upstreams
                    .iter()
                    .map(|u| json!({ "dial": format!("{}:{}", u.host, u.port) }))
                    .collect();

                let mut reverse_proxy = json!({
                    "handler": "reverse_proxy",
                    "upstreams": upstream_objects,
                    "load_balancing": { "retries": 2 }
                });

                // on node setup we extract the remote ca and save it to the db
                // here the main server injects that ca so caddy trusts the remote node
                // we strip the pem headers because caddy expects raw base64 der
                if let Some(root_ca) = &entry.tls_root_ca {
                    let base64_der = root_ca
                        .replace("-----BEGIN CERTIFICATE-----", "")
                        .replace("-----END CERTIFICATE-----", "")
                        .replace(['\n', '\r'], "")
                        .trim()
                        .to_string();

                    let mut tls_config = json!({
                        "ca": {
                            "provider": "inline",
                            "trusted_ca_certs": [base64_der]
                        }
                    });

                    // when routing from the main server to a remote node, override sni so the
                    // remote node presents its self-signed cert instead of failing on a custom domain
                    if let Some(server_name) = &entry.tls_server_name {
                        tls_config["server_name"] = json!(server_name);
                    }

                    reverse_proxy["transport"] = json!({
                        "protocol": "http",
                        "tls": tls_config
                    });
                }

                let is_public = matches!(entry.visibility, AppVisibility::Public);

                let encode = json!({
                    "handler": "encode",
                    "encodings": { "zstd": {}, "gzip": {} },
                    "prefer": ["zstd", "gzip"]
                });

                let handle_chain = if is_public {
                    vec![
                        encode,
                        json!({
                            "handler": "headers",
                            "response": { "set": security_headers }
                        }),
                        reverse_proxy,
                    ]
                } else {
                    vec![
                        encode,
                        json!({
                            "handler": "headers",
                            "response": { "set": security_headers }
                        }),
                        json!({
                            "handler": "subroute",
                            "routes": [
                                {
                                    "match": [{ "path": ["/_slasha/*"] }],
                                    "handle": [
                                        {
                                            "handler": "reverse_proxy",
                                            "upstreams": [{ "dial": slasha_upstream }]
                                        }
                                    ]
                                },
                                {
                                    "handle": [
                                        json!({
                                            "handler": "reverse_proxy",
                                            "upstreams": [{ "dial": slasha_upstream }],
                                            "rewrite": {
                                                "method": "GET",
                                                "uri": "/_slasha/app-access/check"
                                            },
                                            "headers": {
                                                "request": {
                                                    "set": {
                                                        "X-Forwarded-Method": ["{http.request.method}"],
                                                        "X-Forwarded-Uri": ["{http.request.uri}"]
                                                    }
                                                }
                                            },
                                            "handle_response": [
                                                {
                                                    "match": { "status_code": [2] },
                                                    "routes": [
                                                        {
                                                            "handle": [
                                                                { "handler": "vars" }
                                                            ]
                                                        }
                                                    ]
                                                }
                                            ]
                                        }),
                                        reverse_proxy
                                    ]
                                }
                            ]
                        }),
                    ]
                };

                json!({
                    "match": [{ "host": [entry.domain] }],
                    "handle": handle_chain
                })
            })
            .collect();

        let mut server = json!({
            "listen": [":80", ":443"],
            "routes": caddy_routes
        });

        if !env.is_production() {
            server["automatic_https"] = json!({ "disable_redirects": true });
        }

        let mut apps = json!({
            "http": {
                "servers": {
                    "srv0": server
                }
            }
        });

        // forces self-signed certs for remote nodes on the platform domain.
        // the main server proxies requests to them and trusts their CA.
        //
        // note: public browsers accessing the remote node directly via the platform
        // domain will see an untrusted CA warning.
        if !env.is_production() || !self_signed_domains.is_empty() {
            let mut policies = Vec::new();
            if !env.is_production() {
                policies.push(json!({ "issuers": [{ "module": "internal" }] }));
            } else if !self_signed_domains.is_empty() {
                policies.push(json!({
                    "subjects": self_signed_domains,
                    "issuers": [{ "module": "internal" }]
                }));
            }

            apps["tls"] = json!({
                "automation": {
                    "policies": policies
                }
            });
        }

        json!({
            "admin": { "listen": "localhost:2019" },
            "apps": apps,
        })
    }

    /// Builds and applies a new routing configuration to a Caddy instance.
    ///
    /// # Arguments
    ///
    /// * `routes` - List of route entries to configure ([`RouteEntry`]).
    /// * `self_signed_domains` - List of domains requiring self-signed TLS.
    /// * `env` - Current application environment ([`Env`]).
    /// * `docker` - Docker client for the node running the proxy container.
    ///
    /// # Returns
    ///
    /// A [`ProxyResult`] indicating success or failure.
    pub async fn apply_routes(
        &self,
        routes: &[RouteEntry],
        self_signed_domains: &[String],
        env: Env,
        slasha_upstream: &str,
        docker: &Docker,
    ) -> ProxyResult<()> {
        let config = Self::build_routes_config(routes, self_signed_domains, env, slasha_upstream);
        self.apply_config(&config, docker).await
    }

    fn security_headers(env: Env) -> Value {
        let mut headers = serde_json::Map::new();
        headers.insert("X-Content-Type-Options".into(), json!(["nosniff"]));
        headers.insert("X-Frame-Options".into(), json!(["DENY"]));
        headers.insert(
            "Referrer-Policy".into(),
            json!(["strict-origin-when-cross-origin"]),
        );
        headers.insert("Permissions-Policy".into(), json!(["interest-cohort=()"]));

        // hsts forces browsers to only use https.
        //
        // note: if sent during local dev, a broken self-signed cert
        // will permanently lock you out of localhost, that is why we only send it in production.
        if env.is_production() {
            headers.insert(
                "Strict-Transport-Security".into(),
                json!(["max-age=31536000; includeSubDomains"]),
            );
        }

        Value::Object(headers)
    }

    async fn apply_config(&self, config: &Value, docker: &Docker) -> ProxyResult<()> {
        let body = serde_json::to_vec(config)
            .map_err(|e| ProxyError::Caddy(format!("failed to serialize caddy config: {e}")))?;

        exec_in_proxy(docker, &["sh", "-c", RELOAD_SCRIPT], Some(body)).await
    }
}
