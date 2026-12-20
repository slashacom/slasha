use std::{
    path::{Path, PathBuf},
    process::Stdio,
};

use bytes::Bytes;
use slasha_db::{app::App, deployment::Deployment};
use tempfile::TempDir;
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command as TokioCommand,
};

use crate::{
    docker::{DockerError, DockerResult, app::image::image_tag, spawn_failed},
    logs::LogWriter,
    node_registry::DockerSshEnv,
};

/// Builds a Docker image for a deployment using Dockerfile instructions via the Docker CLI.
///
/// # Arguments
///
/// * `log` - Log writer for output streaming ([`LogWriter`]).
/// * `app` - Target application model ([`App`]).
/// * `deployment` - Target deployment model ([`Deployment`]).
/// * `ssh_env` - Optional [`DockerSshEnv`] configuration for remote node build execution.
pub async fn build_docker(
    log: &LogWriter,
    app: &App,
    deployment: &Deployment,
    ssh_env: Option<&DockerSshEnv>,
) -> DockerResult<()> {
    let (tmp, image_tag) = prepare_build_context(log, app, deployment).await?;
    // Dockerfiles in a subdirectory conventionally build from the repository
    // root (`docker build -f apps/api/Dockerfile .`) so workspace packages
    // stay in context; only the Dockerfile location follows the root directory.
    let dockerfile_path = resolve_build_dir(tmp.path(), app, deployment)?.join("Dockerfile");
    ensure_inside_checkout(tmp.path(), &dockerfile_path)?;

    build_image_cli(log, &image_tag, &dockerfile_path, tmp.path(), ssh_env, None).await
}

/// Builds a Docker image using the Railpack buildpack engine via the Docker CLI.
///
/// # Arguments
///
/// * `log` - Log writer for output streaming ([`LogWriter`]).
/// * `app` - Target application model ([`App`]).
/// * `deployment` - Target deployment model ([`Deployment`]).
/// * `ssh_env` - Optional [`DockerSshEnv`] configuration for remote node build execution.
pub async fn build_railpack(
    log: &LogWriter,
    app: &App,
    deployment: &Deployment,
    ssh_env: Option<&DockerSshEnv>,
) -> DockerResult<()> {
    let (tmp, image_tag) = prepare_build_context(log, app, deployment).await?;
    let tmp_path = tmp.path();

    // The app's root directory is both what railpack analyzes and the build
    // context BuildKit copies from, so plan paths and COPY sources line up.
    let context_dir = resolve_build_dir(tmp_path, app, deployment)?;

    // Keep the plan outside the context so it is not copied into the image.
    let plan_path = tmp_path.join("railpack-plan.json");
    let info_path = tmp_path.join("railpack-info.json");

    log.stdout("Running railpack prepare…");

    let prepare_child = TokioCommand::new("railpack")
        .arg("prepare")
        .arg(&context_dir)
        .arg("--plan-out")
        .arg(&plan_path)
        .arg("--info-out")
        .arg(&info_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|err| spawn_failed("railpack prepare", &err))?;

    stream_command_output(prepare_child, log, "railpack prepare").await?;

    let _ = tokio::fs::remove_file(&info_path).await;

    log.stdout("Prepare complete, starting BuildKit build on node…");

    build_image_cli(
        log,
        &image_tag,
        &plan_path,
        &context_dir,
        ssh_env,
        Some(&[("BUILDKIT_SYNTAX", "ghcr.io/railwayapp/railpack-frontend")]),
    )
    .await
}

/// Resolves the directory the image is built from: the checked-out repository joined with the app's root directory.
///
/// # Arguments
///
/// * `checkout` - Base path of the checked-out repository ([`Path`]).
/// * `app` - Target application model ([`App`]).
/// * `deployment` - Target deployment model ([`Deployment`]).
///
/// # Returns
///
/// A [`DockerResult`] containing the resolved build directory ([`PathBuf`]).
fn resolve_build_dir(checkout: &Path, app: &App, deployment: &Deployment) -> DockerResult<PathBuf> {
    if app.root_dir.is_empty() {
        return Ok(checkout.to_path_buf());
    }

    let dir = checkout.join(&app.root_dir);
    if !dir.is_dir() {
        return Err(DockerError::BuildFailed(format!(
            "Root directory '{}' does not exist at commit {}; fix it in the app settings",
            app.root_dir, deployment.commit_sha
        )));
    }

    ensure_inside_checkout(checkout, &dir)?;

    Ok(dir)
}

fn ensure_inside_checkout(checkout: &Path, path: &Path) -> DockerResult<()> {
    let relative = path.strip_prefix(checkout).unwrap_or(path).display();
    let root = checkout.canonicalize()?;
    let resolved = path.canonicalize().map_err(|err| {
        DockerError::BuildFailed(format!("Could not resolve '{relative}': {err}"))
    })?;

    if !resolved.starts_with(&root) {
        return Err(DockerError::BuildFailed(format!(
            "'{relative}' resolves outside the repository; symlinks must point inside the repository"
        )));
    }

    Ok(())
}

/// Prepares a temporary directory containing the archived repository files at the target commit SHA.
///
/// # Arguments
///
/// * `log` - Log writer for output streaming ([`LogWriter`]).
/// * `app` - Target application model ([`App`]).
/// * `deployment` - Target deployment model ([`Deployment`]).
///
/// # Returns
///
/// A tuple containing the temporary working directory ([`TempDir`]) and calculated image tag string.
async fn prepare_build_context(
    log: &LogWriter,
    app: &App,
    deployment: &Deployment,
) -> DockerResult<(TempDir, String)> {
    let repo_path = Path::new(&app.repo_path);
    let commit_sha = &deployment.commit_sha;
    let tag = image_tag(&app.slug, &deployment.id);

    let tmp = TempDir::new()?;
    let tmp_path = tmp.path();

    log.stdout(format!("Checking out commit {} to temp dir", commit_sha));

    let source_tar = build_git_tar(repo_path, commit_sha).await?;
    tar_to_directory(source_tar, tmp_path).await?;

    Ok((tmp, tag))
}

/// Creates a tar archive of a repository at a specific Git commit SHA.
///
/// # Arguments
///
/// * `repo_path` - Path to the local Git repository directory ([`Path`]).
/// * `commit_sha` - Commit SHA string to archive.
///
/// # Returns
///
/// A [`DockerResult`] containing the tar archive bytes ([`Bytes`]).
async fn build_git_tar(repo_path: &Path, commit_sha: &str) -> DockerResult<Bytes> {
    let out = TokioCommand::new("git")
        .args(["archive", "--format=tar", commit_sha])
        .current_dir(repo_path)
        .output()
        .await
        .map_err(|err| spawn_failed("git archive", &err))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).into_owned();
        return Err(DockerError::GitArchiveFailed(stderr));
    }

    Ok(Bytes::from(out.stdout))
}

/// Extracts a tar archive byte stream into a destination directory.
///
/// # Arguments
///
/// * `tar_bytes` - Tar archive content bytes ([`Bytes`]).
/// * `dest` - Target directory path ([`Path`]).
async fn tar_to_directory(tar_bytes: Bytes, dest: &Path) -> DockerResult<()> {
    let mut child = TokioCommand::new("tar")
        .args(["-xf", "-"])
        .current_dir(dest)
        .stdin(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|err| spawn_failed("tar", &err))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(&tar_bytes).await?;
    }

    let status = child.wait().await?;

    if !status.success() {
        return Err(DockerError::BuildFailed(format!(
            "Extract git archive failed with exit status {}",
            status
        )));
    }

    Ok(())
}

/// Streams stdout and stderr lines from a child process to a log writer.
///
/// # Arguments
///
/// * `child` - Active child process handle ([`tokio::process::Child`]).
/// * `log` - Log writer for output streaming ([`LogWriter`]).
/// * `phase_label` - Descriptive label for error reporting.
async fn stream_command_output(
    mut child: tokio::process::Child,
    log: &LogWriter,
    phase_label: &str,
) -> DockerResult<()> {
    async fn drain<R>(
        reader: Option<BufReader<R>>,
        mut emit: impl FnMut(String),
    ) -> DockerResult<()>
    where
        R: tokio::io::AsyncRead + Unpin,
    {
        if let Some(reader) = reader {
            let mut lines = reader.lines();

            while let Some(line) = lines.next_line().await? {
                emit(line);
            }
        }
        Ok(())
    }

    let stdout = child.stdout.take().map(BufReader::new);
    let stderr = child.stderr.take().map(BufReader::new);

    tokio::try_join!(
        drain(stdout, |line| log.stdout(line)),
        drain(stderr, |line| log.stderr(line)),
    )?;

    let status = child.wait().await?;
    if !status.success() {
        return Err(DockerError::BuildFailed(format!(
            "{} failed with exit status {}",
            phase_label, status
        )));
    }

    Ok(())
}

/// Builds a Docker image by executing the `docker buildx build` CLI process.
///
/// # Arguments
///
/// * `log` - Log writer for output streaming ([`LogWriter`]).
/// * `image_tag` - Target image repository tag string.
/// * `build_file` - Path to the Dockerfile or build specification file ([`Path`]).
/// * `context_dir` - Path to the build context directory ([`Path`]).
/// * `ssh_env` - Optional [`DockerSshEnv`] configuration for remote node build execution.
/// * `build_args` - Optional slice of key-value build argument pairs.
async fn build_image_cli(
    log: &LogWriter,
    image_tag: &str,
    build_file: &Path,
    context_dir: &Path,
    ssh_env: Option<&DockerSshEnv>,
    build_args: Option<&[(&str, &str)]>,
) -> DockerResult<()> {
    let mut cmd = TokioCommand::new("docker");

    if let Some(env) = ssh_env {
        cmd.env("DOCKER_HOST", &env.docker_host);
        cmd.env("SLASHA_SSH_KEY", &env.key_path);
        cmd.env("SLASHA_SSH_CONFIG", &env.config_path);
        cmd.env("SLASHA_KNOWN_HOSTS", &env.known_hosts_path);

        let current_path = std::env::var("PATH").unwrap_or_default();
        cmd.env(
            "PATH",
            format!("{}:{}", env.bin_dir.display(), current_path),
        );
    }

    cmd.arg("buildx")
        .arg("build")
        .arg("--progress")
        .arg("plain")
        .arg("-t")
        .arg(image_tag)
        .arg("-f")
        .arg(build_file);

    if let Some(args) = build_args {
        for (k, v) in args {
            cmd.arg("--build-arg").arg(format!("{k}={v}"));
        }
    }

    cmd.arg(context_dir);

    let child = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|err| spawn_failed("docker buildx build", &err))?;

    stream_command_output(child, log, "docker buildx build").await?;

    log.stdout(format!("Image built and tagged as {}", image_tag));

    Ok(())
}
