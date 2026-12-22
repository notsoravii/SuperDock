"""Writes app/THIRD_PARTY_NOTICES.txt: the licence text of every crate in the Windows build. Run after changing a dependency."""
import json, pathlib, subprocess
root = pathlib.Path(__file__).parent.parent
m = json.loads(subprocess.run(['cargo', 'metadata', '--format-version', '1', '--offline', '--filter-platform', 'x86_64-pc-windows-gnu'],
                              cwd=root, capture_output=True, check=True).stdout)
used, texts, bare = {n['id'] for n in m['resolve']['nodes']}, {}, []
for p in m['packages']:
    if p['id'] not in used or p['id'] in m['workspace_members']:
        continue
    folder, name = pathlib.Path(p['manifest_path']).parent, f"{p['name']} {p['version']} ({p['license'] or 'see text'})"
    found = [f for f in folder.iterdir() if f.is_file() and f.name.upper().startswith(('LICENSE', 'LICENCE', 'COPYING', 'NOTICE', 'UNLICENSE'))]
    for f in found:
        texts.setdefault(f.read_text('utf8', 'replace').strip(), set()).add(name)
    if not found:
        bare.append(f"{name} {p['repository'] or ''}")
line = '\n' + '=' * 78 + '\n'
out = 'SuperDock includes the parts below. Each keeps its own licence.\n\nInterface icons: Phosphor Icons, MIT License, Copyright (c) 2023 Phosphor Icons\n'
out += '\nBackground removal model: IS-Net from the DIS project by Xuebin Qin and others (github.com/xuebinqin/DIS), Apache License 2.0, changed: weights stored in 8 bits\n'
out += '\nNamed in the package without a separate licence file:\n' + '\n'.join(sorted(bare)) + '\n'
for text, names in sorted(texts.items(), key=lambda t: min(t[1])):
    out += line + '\n'.join(sorted(names)) + '\n\n' + text + '\n'
(root / 'app/THIRD_PARTY_NOTICES.txt').write_text(out, 'utf8')
print(len(texts), 'texts,', len(bare), 'without a file,', len(out) // 1024, 'KB')
