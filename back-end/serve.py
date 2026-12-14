import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from datetime import datetime

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL_DIR = os.path.dirname(os.path.abspath(__file__))
API_DIR = os.path.abspath(os.environ.get("SRI_API_DIR") or os.path.join(MODEL_DIR, "api"))
FRONT_DIR = os.path.join(ROOT_DIR, "front-end")
API_PORT = os.environ.get("SRI_API_PORT", "8000")
FRONT_PORT = os.environ.get("SRI_FRONT_PORT", "5173")
API_ORIGIN = f"http://127.0.0.1:{API_PORT}"
FRONT_ORIGIN = f"http://localhost:{FRONT_PORT}"

ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
NOISE_PATTERNS = (
    "Started server process",
    "Waiting for application startup",
    "Application startup complete",
    "Uvicorn running on",
    "press h + enter to show help",
    "VITE v",
    "Local:",
    "Re-optimizing dependencies",
)
PRINT_LOCK = threading.Lock()


def log(tag: str, message: str) -> None:
    ts = datetime.now().strftime("%H:%M:%S")
    with PRINT_LOCK:
        print(f"[{ts}] [{tag}] {message}", flush=True)


def stream_output(proc: subprocess.Popen, tag: str) -> None:
    if proc.stdout is None:
        return
    for raw_line in proc.stdout:
        line = ANSI_RE.sub("", raw_line).strip()
        if not line or any(pattern in line for pattern in NOISE_PATTERNS):
            continue
        log(tag, line)


def print_banner() -> None:
    print("=" * 60, flush=True)
    print("  SIPMA - Sistem Informasi Penjadwalan Mata Kuliah Akademik", flush=True)
    print("=" * 60, flush=True)


def print_ready_summary(api_elapsed: float, front_elapsed: float) -> None:
    print("-" * 60, flush=True)
    print(f"  Status   : AKTIF (Backend {api_elapsed:.1f}s | Frontend {front_elapsed:.1f}s)", flush=True)
    print(f"  Portal   : {FRONT_ORIGIN}", flush=True)
    print(f"  API Docs : {API_ORIGIN}/docs", flush=True)
    print("  Keluar   : Tekan Ctrl+C", flush=True)
    print("-" * 60, flush=True)


def wait_until_ready(procs: dict[str, subprocess.Popen], url: str, label: str) -> float:
    started = time.monotonic()
    deadline = started + 60
    while time.monotonic() < deadline:
        for name, proc in procs.items():
            if proc.poll() is not None:
                raise RuntimeError(f"{name} berhenti dengan kode {proc.returncode}.")
        try:
            with urllib.request.urlopen(url, timeout=1):
                return time.monotonic() - started
        except (urllib.error.URLError, TimeoutError):
            time.sleep(0.5)
    raise RuntimeError(f"{label} belum siap setelah 60 detik.")


def main() -> int:
    node = shutil.which("node")
    vite = os.path.join(FRONT_DIR, "node_modules", "vite", "bin", "vite.js")
    if not node or not os.path.isfile(vite) or not os.path.isdir(API_DIR):
        log("ERROR", "Periksa instalasi Node.js, dependensi front-end (npm ci), dan folder API.")
        return 1

    print_banner()
    procs: dict[str, subprocess.Popen] = {}
    readers: list[threading.Thread] = []
    try:
        for port in (API_PORT, FRONT_PORT):
            try:
                connection = socket.create_connection(("127.0.0.1", int(port)), timeout=1)
            except OSError:
                continue
            with connection:
                raise RuntimeError(f"Port {port} masih dipakai. Hentikan server lama sebelum membuka SIPMA.")

        log("INFO", f"Menyalakan Backend FastAPI (port {API_PORT})...")
        procs["FastAPI"] = subprocess.Popen(
            [
                sys.executable, "-u", "-m", "uvicorn", "app.main:app",
                "--host", "127.0.0.1", "--port", API_PORT, "--no-access-log",
            ],
            cwd=API_DIR,
            env={**os.environ, "SRI_MODEL_DIR": MODEL_DIR},
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        t_api = threading.Thread(target=stream_output, args=(procs["FastAPI"], "API"), daemon=True)
        t_api.start()
        readers.append(t_api)
        api_elapsed = wait_until_ready(procs, f"{API_ORIGIN}/", "FastAPI")
        log("OK", f"Backend FastAPI siap ({api_elapsed:.1f}s)")

        log("INFO", f"Menyalakan Frontend React/Vite (port {FRONT_PORT})...")
        procs["React"] = subprocess.Popen(
            [node, vite, "--port", FRONT_PORT],
            cwd=FRONT_DIR,
            env={**os.environ, "SRI_API_ORIGIN": API_ORIGIN},
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        t_front = threading.Thread(target=stream_output, args=(procs["React"], "WEB"), daemon=True)
        t_front.start()
        readers.append(t_front)
        front_elapsed = wait_until_ready(procs, f"http://127.0.0.1:{FRONT_PORT}/", "React")
        log("OK", f"Frontend React/Vite siap ({front_elapsed:.1f}s)")

        print_ready_summary(api_elapsed, front_elapsed)
        if os.environ.get("SRI_NO_BROWSER") != "1":
            webbrowser.open(FRONT_ORIGIN)

        while True:
            for name, p in procs.items():
                rc = p.poll()
                if rc is not None:
                    log("ERROR", f"{name} berhenti mendadak dengan exit code {rc}!")
                    return rc or 1
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("", flush=True)
        log("INFO", "Menghentikan semua server...")
        return 0
    except (OSError, RuntimeError, ValueError) as exc:
        log("ERROR", str(exc))
        return 1
    finally:
        for p in procs.values():
            if p.poll() is None:
                if os.name == "nt":
                    # The Windows venv executable can have a separate Python child.
                    subprocess.run(["taskkill.exe", "/PID", str(p.pid), "/T", "/F"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                if p.poll() is None:
                    p.terminate()
        for p in procs.values():
            p.wait()
        for t in readers:
            t.join(timeout=1)


if __name__ == "__main__":
    raise SystemExit(main())
