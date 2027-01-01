"""Compiles src/home/home.cpp (or any given .cpp) to a freestanding wasm32 module using clang++ and wasm-ld."""
import glob, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
HOME_DIR = os.path.dirname(HERE)
SRC_DIR = os.path.dirname(HOME_DIR)
ROOT_DIR = os.path.dirname(SRC_DIR)

CPP, OUT = (
    [os.path.abspath(a) for a in sys.argv[1:3]]
    if len(sys.argv) > 2
    else [os.path.join(HOME_DIR, "home.cpp"), os.path.join(ROOT_DIR, "build", "app-designs", "home.wasm")]
)

def has_wasm_tools(bin_dir):
    if not bin_dir or not os.path.isdir(bin_dir):
        return False
    ext = ".exe" if os.name == "nt" else ""
    return os.path.isfile(os.path.join(bin_dir, "clang++" + ext)) and os.path.isfile(os.path.join(bin_dir, "wasm-ld" + ext))

def find_wasm_bin():
    candidates = []
    if os.environ.get("WASM_CLANG"):
        candidates.append(os.environ["WASM_CLANG"])
    for env_key in ("ANDROID_NDK_LATEST_HOME", "ANDROID_NDK_HOME", "ANDROID_NDK_ROOT", "ANDROID_NDK"):
        ndk = os.environ.get(env_key)
        if ndk:
            candidates.extend(sorted(glob.glob(os.path.join(ndk, "toolchains", "llvm", "prebuilt", "*", "bin")), reverse=True))
    sdk_roots = [
        os.environ.get("ANDROID_SDK_ROOT"),
        os.environ.get("ANDROID_HOME"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Android", "Sdk"),
        r"C:\Android\android-sdk",
    ]
    for sdk in sdk_roots:
        if sdk:
            candidates.extend(sorted(glob.glob(os.path.join(sdk, "ndk", "*", "toolchains", "llvm", "prebuilt", "*", "bin")), reverse=True))
    candidates.append(r"C:\Program Files\LLVM\bin")
    wasm_ld = shutil.which("wasm-ld")
    if wasm_ld:
        candidates.append(os.path.dirname(wasm_ld))
    for c in candidates:
        if has_wasm_tools(c):
            return c
    raise SystemExit("Could not find clang++ and wasm-ld. Set WASM_CLANG or install LLVM / Android NDK.")

bin_dir = find_wasm_bin()
ext = ".exe" if os.name == "nt" else ""
clangxx = os.path.join(bin_dir, "clang++" + ext)
wasm_ld = os.path.join(bin_dir, "wasm-ld" + ext)
os.makedirs(os.path.dirname(OUT), exist_ok=True)

tmp = tempfile.mkdtemp(prefix="dotkin-wasm-")
try:
    src_inc = os.environ.get("DOTKIN_SRC", SRC_DIR)
    obj = os.path.join(tmp, "page.o")

    def run(*cmd):
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode:
            errs = "\n".join(l for l in r.stderr.splitlines() if "error" in l.lower())
            print((errs or r.stderr)[:3000], file=sys.stderr)
            sys.exit(r.returncode)

    run(
        clangxx, "--target=wasm32", "-std=c++20", "-O3", "-msimd128", "-mbulk-memory",
        "-ffast-math", "-fno-finite-math-only", "-fno-exceptions", "-fno-rtti", "-fno-threadsafe-statics",
        "-fno-builtin-calloc",
        "-nostdinc++", "-nostdlib",
        "-I" + os.path.join(HERE, "shim"),
        "-I" + src_inc,
        "-I" + HERE,
        "-c", CPP, "-o", obj,
    )
    run(
        wasm_ld, obj, "-o", OUT,
        "--no-entry", "--export=__wasm_call_ctors", "--export=memory",
        "--allow-undefined", "-z", "stack-size=1048576", "-O3", "--strip-all",
    )
    print(os.path.basename(OUT), os.path.getsize(OUT))
finally:
    shutil.rmtree(tmp, ignore_errors=True)
