use std::{
    net::{IpAddr, SocketAddr},
    sync::Arc,
    time::{Duration, Instant},
};

use axum::{
    extract::{ConnectInfo, Request, State},
    http::{StatusCode, header},
    middleware::Next,
    response::{IntoResponse, Response},
};
use dashmap::DashMap;

#[derive(Clone, Copy)]
pub struct RateLimit {
    pub max_requests: u32,
    pub window: Duration,
}

#[derive(Clone)]
pub struct RateLimiter {
    inner: Arc<RateLimiterInner>,
}

struct RateLimiterInner {
    limit: RateLimit,
    buckets: DashMap<IpAddr, Bucket>,
}

struct Bucket {
    count: u32,
    window_start: Instant,
}

impl RateLimiter {
    pub fn new(limit: RateLimit) -> Self {
        Self {
            inner: Arc::new(RateLimiterInner {
                limit,
                buckets: DashMap::new(),
            }),
        }
    }

    fn check(&self, ip: IpAddr) -> bool {
        let now = Instant::now();
        let window = self.inner.limit.window;
        let max = self.inner.limit.max_requests;

        if self.inner.buckets.len() >= 1024 {
            self.inner
                .buckets
                .retain(|_, b| now.duration_since(b.window_start) <= window);
        }

        let mut entry = self.inner.buckets.entry(ip).or_insert(Bucket {
            count: 0,
            window_start: now,
        });

        if now.duration_since(entry.window_start) > window {
            entry.count = 0;
            entry.window_start = now;
        }

        if entry.count >= max {
            return false;
        }
        entry.count += 1;
        true
    }
}

pub async fn rate_limit_middleware(
    State(limiter): State<RateLimiter>,
    request: Request,
    next: Next,
) -> Response {
    let ip = client_ip(&request);

    if let Some(ip) = ip
        && !limiter.check(ip)
    {
        return (
            StatusCode::TOO_MANY_REQUESTS,
            [(header::RETRY_AFTER, "60")],
            "rate limit exceeded\n",
        )
            .into_response();
    }

    next.run(request).await
}

fn is_trusted_proxy(ip: IpAddr) -> bool {
    match ip.to_canonical() {
        IpAddr::V4(v4) => v4.is_loopback() || v4.is_private(),
        IpAddr::V6(v6) => v6.is_loopback() || v6.is_unique_local(),
    }
}

fn client_ip(request: &Request) -> Option<IpAddr> {
    let peer = request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()?
        .0
        .ip();

    if !is_trusted_proxy(peer) {
        return Some(peer);
    }

    let forwarded = request
        .headers()
        .get("x-forwarded-for")
        .and_then(|h| h.to_str().ok())
        .and_then(|s| s.rsplit(',').next())
        .map(str::trim)
        .and_then(|s| s.parse().ok());

    Some(forwarded.unwrap_or(peer))
}
