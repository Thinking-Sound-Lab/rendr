"""Serialize local handoffs. The calling agent owns worker creation and review."""
import argparse, json, os, tomllib
from pathlib import Path
from contextlib import contextmanager
ROLES=('cut','motion','caption','look','sound')
ROOT=Path(__file__).resolve().parents[1]
def profile(name):
 d=tomllib.loads((ROOT/'agents'/f'{name}.toml').read_text())
 if d.get('name')!=name or not d.get('developer_instructions','').strip(): raise ValueError(name)
 return d['developer_instructions'].strip()
@contextmanager
def lock(folder):
 # A process-level lock prevents competing coordinators from claiming two roles.
 import fcntl
 with (folder/'.reel.lock').open('a') as f:
  fcntl.flock(f,fcntl.LOCK_EX)
  yield
def run():
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument('folder',type=Path,help='One work directory per edit')
 p.add_argument('action',choices=['status','begin','finish','rewind'])
 p.add_argument('role',nargs='?',choices=ROLES)
 p.add_argument('files',nargs='*',type=Path,help='Handoffs relative to folder or absolute paths')
 a=p.parse_args()
 job=a.folder.resolve()
 job.mkdir(parents=True,exist_ok=True)
 target=job/'.reel-stages.json'
 with lock(job):
  state=json.loads(target.read_text()) if target.exists() else dict(done={},active=None)
  done=state['done'];active=state['active']
  if list(done)!=list(ROLES[:len(done)]):p.error('Broken stage order')
  expected=ROLES[len(done)] if len(done)<len(ROLES) else None
  if active and active!=expected:p.error('Unexpected active role')
  if a.action!='status' and not a.role:p.error('Provide a role')
  if a.action=='begin':
   if active:p.error(f'{active} is already active')
   if expected!=a.role:p.error(f'Next allowed role is {expected}')
   for files in done.values():
    for path in files:
     file=job/path
     if not file.is_file() or not file.stat().st_size:p.error(f'Missing handoff {file}')
   profile(a.role)
   state['active']=a.role
  elif a.action=='finish':
   if active!=a.role:p.error(f'Active role is {active}')
   if not a.files:p.error('Supply the reviewed handoff file paths')
   paths=[]
   for f in a.files:
    path=(job/f).resolve()
    if not path.is_file() or not path.stat().st_size:p.error(f'No content at {path}')
    paths.append(os.path.relpath(path,job))
   done[active]=paths
   state['active']=None
  elif a.action=='rewind':
   if a.role not in done and a.role!=active:p.error('Role has not started')
   for key in ROLES[ROLES.index(a.role):]:done.pop(key,None)
   state['active']=None
  if a.action!='status':
   tmp=target.with_suffix('.tmp')
   tmp.write_text(json.dumps(state,indent=2)+'\n')
   tmp.replace(target)
  print(json.dumps({'job':str(job),**state,'next':None if state['active'] or len(done)==len(ROLES) else ROLES[len(done)]},indent=2))
  if state['active']:print(profile(state['active']))
if __name__=='__main__':run()
