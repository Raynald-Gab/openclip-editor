"""CPU/GPU choice for speech recognition. CUDA needs an NVIDIA card plus the cuBLAS/cuDNN libraries (npm run setup:gpu)."""
import os,pathlib,sys
_dirs=[]
def add_libraries():
    """Let Windows find the DLLs that pip put in site-packages/nvidia/*/bin. Returns whether any are there."""
    if _dirs:return True
    # The desktop app keeps these libraries in its data folder.
    for base in [*map(pathlib.Path,sys.path),pathlib.Path(os.environ.get('OPENCLIP_DATA') or '.')/'gpu']:
        for folder in (base/'nvidia').glob('*/bin' if os.name=='nt' else '*/lib'):
            _dirs.append(str(folder))
            if os.name=='nt':os.add_dll_directory(str(folder))
    # CTranslate2 loads cuBLAS by bare name while it runs, which searches PATH rather than the added folders.
    if _dirs and os.name=='nt':os.environ['PATH']=os.pathsep.join(_dirs+[os.environ.get('PATH','')])
    return bool(_dirs)
def preload():
    """Linux resolves the libraries by name, so load them up front."""
    if os.name=='nt':return
    import ctypes
    for folder in _dirs:
        for lib in sorted(pathlib.Path(folder).glob('lib*.so*')):
            try:ctypes.CDLL(str(lib),mode=ctypes.RTLD_GLOBAL)
            except OSError:pass
def cuda_ready():
    try:
        add_libraries();preload()
        import ctranslate2
        return ctranslate2.get_cuda_device_count()>0
    except Exception:return False
def status():
    cuda=cuda_ready();return {'cuda':cuda,'libraries':bool(_dirs)}
def load_whisper(source,threads,root,device=None,note=lambda message:None):
    """(model, 'cuda'|'cpu'). Tries the GPU first and proves it with a short run: missing libraries only fail there."""
    device=device or os.environ.get('OPENCLIP_DEVICE','auto')
    ready=device!='cpu' and cuda_ready()
    from faster_whisper import WhisperModel
    if ready:
        try:
            import numpy as np
            model=WhisperModel(source,device='cuda',compute_type='int8_float16',num_workers=1,download_root=root)
            list(model.transcribe(np.zeros(16000,dtype=np.float32),language='en',beam_size=1)[0])
            return model,'cuda'
        except Exception as e:note(f'Graphics card not usable for speech ({str(e)[:120]}); using the CPU')
    return WhisperModel(source,device='cpu',compute_type='int8',cpu_threads=max(1,min(16,threads)),num_workers=1,download_root=root),'cpu'
