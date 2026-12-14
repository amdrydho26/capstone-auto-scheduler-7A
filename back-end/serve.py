import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL_DIR = os.path.dirname(os.path.abspath(__file__))
API_DIR = os.path.abspath(os.environ.get("SRI_API_DIR") or os.path.join(ROOT_DIR, "..", "code", "backend"))
FRONT_DIR = os.path.join(ROOT_DIR, "front-end")
API_PORT = os.environ.get("SRI_API_PORT", "8000")
FRONT_PORT = os.environ.get("SRI_FRONT_PORT", "5173")
API_ORIGIN = f"http://127.0.0.1:{API_PORT}"
FRONT_ORIGIN = f"http://localhost:{FRONT_PORT}"


def wait_until_ready(procs: dict[str, subprocess.Popen]) -> None:
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        for name, proc in procs.items():
            if proc.poll() is not None:
                raise RuntimeError(f"{name} berhenti dengan kode {proc.returncode}.")
        try:
            with urllib.request.urlopen(f"{API_ORIGIN}/", timeout=1), urllib.request.urlopen(
                f"http://127.0.0.1:{FRONT_PORT}/", timeout=1
            ):
                return
        except (urllib.error.URLError, TimeoutError):
            time.sleep(0.5)
    raise RuntimeError("FastAPI atau React belum siap setelah 60 detik.")


def main() -> int:
    node = shutil.which("node")
    vite = os.path.join(FRONT_DIR, "node_modules", "vite", "bin", "vite.js")
    if not node or not os.path.isfile(vite) or not os.path.isdir(API_DIR):
        print("[ERROR] Periksa instalasi Node.js, dependensi front-end (npm ci), dan folder API.")
        return 1

    procs: dict[str, subprocess.Popen] = {}
    try:
        for port in (API_PORT, FRONT_PORT):
            try:
                connection = socket.create_connection(("127.0.0.1", int(port)), timeout=1)
            except OSError:
                continue
            with connection:
                raise RuntimeError(f"Port {port} masih dipakai. Hentikan server lama sebelum membuka SIPMA.")
        procs["FastAPI"] = subprocess.Popen(
            [sys.executable, "-u", "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", API_PORT],
            cwd=API_DIR,
            env={**os.environ, "SRI_MODEL_DIR": MODEL_DIR},
        )
        procs["React"] = subprocess.Popen(
            [node, vite, "--port", FRONT_PORT],
            cwd=FRONT_DIR,
            env={**os.environ, "SRI_API_ORIGIN": API_ORIGIN},
        )
        wait_until_ready(procs)
        print(f"[MONITOR] SIPMA: {FRONT_ORIGIN} | API docs: {API_ORIGIN}/docs (Ctrl+C untuk berhenti)", flush=True)
        if os.environ.get("SRI_NO_BROWSER") != "1":
            webbrowser.open(FRONT_ORIGIN)
        while True:
            for name, p in procs.items():
                rc = p.poll()
                if rc is not None:
                    print(f"\n[ERROR] {name} berhenti mendadak dengan exit code {rc}!", flush=True)
                    return rc or 1
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\n[MONITOR] Menghentikan semua server...", flush=True)
        return 0
    except (OSError, RuntimeError, ValueError) as exc:
        print(f"[ERROR] {exc}", flush=True)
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


if __name__ == "__main__":
    raise SystemExit(main())
