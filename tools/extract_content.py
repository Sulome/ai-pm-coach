# 从草稿目录的 md 讲解正文里抽出用户看的那一段，生成 js/content.js
# 用法：python3 tools/extract_content.py
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(os.path.dirname(ROOT), '草稿', 'AI产品经理陪练')
SRC = os.path.normpath(SRC)

FILES = {
    'l11': '第一层讲解正文-v3-20261207.md',
    'l12': '第一层1-2底牌页正文-v2-20261207.md',
    'level1': '关1讲解正文-v3-20261207.md',
    'level2': '关2讲解正文-v2-20261207.md',
    'level3': '关3讲解正文-v7-20261207.md',
    'level4': '关4讲解正文-v3-20261207.md',
}

def read(name):
    p = os.path.join(SRC, name)
    if not os.path.exists(p):
        sys.exit('缺文件: ' + p)
    return open(p, encoding='utf-8').read()

def block(s, head):
    i = s.find(head)
    if i < 0:
        return ''
    i = s.find('\n', i) + 1
    j = s.find('\n## ', i)
    return s[i:j if j > 0 else len(s)].strip()

def title(s):
    m = re.search(r'## 页面标题[^\n]*\n+\*\*(.+?)\*\*', s)
    return m.group(1).strip() if m else ''

bodies, titles, actions = {}, {}, {}
for k, f in FILES.items():
    s = read(f)
    bodies[k] = re.sub(r'\n+-{3,}\s*$', '', block(s, '## 正文（用户看到的就是下面这些）')).strip()
    titles[k] = title(s)
    if k.startswith('level'):
        actions[k] = block(s, '## 本关过关动作（页面显示）')

# 第三层：三页写在同一份文档里，按「## 页 3-x」切段，再各抽正文
L3_FILE = '第三层讲解正文-v4-20261207.md'
_p = os.path.join(SRC, L3_FILE)
if not os.path.exists(_p):
    sys.exit('缺文件: ' + _p)
_l3 = open(_p, encoding='utf-8').read()
_parts = re.split(r'\n## 页 (3-[123])[^\n]*\n', '\n' + _l3)
for _i in range(1, len(_parts) - 1, 2):
    _key = _parts[_i]            # 3-1 / 3-2 / 3-3
    _seg = _parts[_i + 1]
    _body = re.sub(r'\n+-{3,}\s*$', '', block(_seg, '### 正文（用户看到的就是下面这些）')).strip()
    bodies['l' + _key.replace('-', '')] = _body

if not bodies['level1']:
    sys.exit('关 1 正文抽不出来，检查标题行是否还是「## 正文（用户看到的就是下面这些）」')

js = '/* 讲解正文：由 tools/extract_content.py 从草稿 md 抽取生成，不要手改。 */\n'
js += 'window.CONTENT = ' + json.dumps({'bodies': bodies, 'titles': titles, 'actions': actions},
                                      ensure_ascii=False, indent=1) + ';\n'
open(os.path.join(ROOT, 'js', 'content.js'), 'w', encoding='utf-8').write(js)
print('已生成 js/content.js')
for k in FILES:
    print(' ', k, '正文', len(bodies[k]), '字')
for k in ('l31', 'l32', 'l33'):
    print(' ', k, '正文', len(bodies.get(k, '')), '字')
