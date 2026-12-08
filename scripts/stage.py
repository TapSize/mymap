"""Only public application files enter the GitHub Pages artifact."""
from pathlib import Path
import shutil
r=Path(__file__).resolve().parents[1]
dist=r/'dist'
dist.mkdir(exist_ok=True)
for name in ['index.html','.nojekyll','as350-border-guard.glb','account.js','account.css','account-storage.js','supabase-config.js','suite-design.css','suite-design.js','workspace.js','workspace.css','balance-workspace.js','balance-workspace.css']:
    shutil.copy2(r/name,dist/name)
for name in ['modules','StandartIcons','licenses']:
    shutil.copytree(r/name,dist/name,dirs_exist_ok=True)
assert not (dist/'library').exists(), 'Runtime library must not be published'
print('Public Pages artifact:',dist)
