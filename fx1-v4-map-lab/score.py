import re,sys,collections,itertools,json
from pathlib import Path
family=sys.argv[1]
def parse(label):
    data={}
    for line in Path('results/'+label+'.log').read_text().splitlines():
        m=re.search(r'(WIN|LOSS|DRAW)\s+vs\s+(\w+)\s+seed\s+(\d+)\s+side\s+(\d+)\s+(\S+)',line)
        if not m: continue
        r,o,s,t,why=m.groups()
        k=(o,int(s),int(t))
        assert k not in data
        data[k]=[r,why]
    return data
rows={v:parse(v) for v in ['v2','route','near']}
seeds=list(dict.fromkeys(k[1] for k in rows['v2']))
assert len(seeds)==48 and set(seeds).isdisjoint({(n*2654435761)%2**32 for n in range(1,139)})
keys=set(itertools.product(['brawler','holder','random','hunter'],seeds,[0,1]))
assert all(set(d)==keys for d in rows.values())
# Fixed selection before inspecting any validation results. Break ties in favor of V2.
def wins(name,subset):
    return sum(rows[name][k][0]=='WIN' for k in keys if k[1] in subset)
train={v:wins(v,seeds[:16]) for v in rows}
choice=max(train,key=train.get)
if train[choice]-train['v2']<3: choice='v2'
report=dict(family=family,train=train,choice=choice,test={v:wins(v,seeds[16:]) for v in rows})
print('REPORT',json.dumps(report))
Path('results/report.json').write_text(json.dumps(report))
Path('results/seeds.json').write_text(json.dumps(seeds))
