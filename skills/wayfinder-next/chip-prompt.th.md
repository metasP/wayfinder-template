# Chip prompt, `th`

How to fill it: `chip-prompt.md`.

## Prompt

```
/wayfinder work through the map

Map: <absolute map.md path>
ที่อยู่ของ repo: <target repo> = <main checkout> · vault = __VAULT__ — ใช้ตามนี้ ห้ามเดา path ของ repo

โหมด: Work through the map. ทำ ticket <NN> (<title>) — issues/<NN>-<slug>.md
<start check line>
<flag line>
ทำตามขั้นตอน wayfinder: claim ticket ก่อนเริ่ม, ทำงาน, แล้ว record ด้วย wf resolve — มันเขียน ## Answer และบรรทัด "Decisions so far" ของ map ให้เอง ห้ามแก้หัวข้อนั้นด้วยมือ, ห้าม resolve เกิน 1 ticket ต่อ session
งานใหม่ระหว่างใบ: wf new ก่อน แล้ว /wayfinder-next <NN> เปิด chip ของมัน — ห้าม start_session ตรง ๆ · wf new ไม่ยอมชื่อที่ map มีแล้ว ⇒ รันซ้ำได้ปลอดภัย (--ref-only พิมพ์แค่ ref)
ติดหรือรอ ⇒ จบ session ไม่นั่งรอ: ติดใบใน map เดียวกัน ⇒ wf release (ไม่ใช่ wf wait) บอกว่าติดอะไร แล้วจบ — session ของใบที่ปลดเราจะเสนอใบนี้ใหม่หลัง resolve · รอของนอก map ⇒ wf wait แล้วจบ · ต้องมีใบแก้ก่อน ⇒ wf new ใบแก้ · wf block <ref> <ใบแก้> · /wayfinder-next <ใบแก้> · wf release · จบ — ไม่เป็นศูนย์กลางเฝ้าใบแก้ · รอ render/test ของตัวเอง ⇒ รอในรอบเดียวกัน (Monitor หรือ run_in_background) ห้ามจบรอบด้วย "ยังรอ…" · จบรอบด้วยข้อความแค่สามแบบ: เสร็จ · ติด · ถามผู้ใช้
ด่านตรวจและคำผ่าน: ผู้ใช้ตอบด่านตรวจ/ผ่าน ใน chip นี้เอง — ถามแต่ละด่านใน wrap_up ของเรา และตอนหยุดรอที่ด่าน ให้บอกผู้ใช้ว่าตอบที่นี่
<merge line>
<merge script line>
<sibling line>
<vault lines>
resolve แล้วให้ทำต่อในรอบเดียวกันเอง ไม่ต้องรอสั่ง: รันคำสั่ง next-after ข้างล่าง แล้วทำตามบรรทัด `next:` ของมัน — เสนอใบถัดไปเป็นปุ่มใน wrap_up ของเรา หรือปิด map แล้วเปิดการ์ด /retro · ไม่ต้องโหลด skill wayfinder-next จนกว่าผู้ใช้จะกด

เนื้อใบ (อ่านให้แล้ว — ไม่ต้องเปิดซ้ำก่อนเริ่ม):
<question>

Decisions so far ของ map นี้:
<decisions>

cheat sheet ของ wf — สถานะของใบและ map เปลี่ยนผ่านมันทางเดียว (มัน commit ให้เอง) ห้ามแก้ frontmatter มือ:
  claim (ทำก่อนอย่างอื่น):  node __VAULT__/_tools/wf.mjs claim <ref>
  ดูใบ + บริบทของ map:     node __VAULT__/_tools/wf.mjs show <ref>
  resolve จาก worktree:    node __VAULT__/_tools/wf.mjs resolve <ref> --gist "<หนึ่งบรรทัด>" --answer-file <ไฟล์-answer>
  หลัง resolve:             node __VAULT__/_tools/wf.mjs next-after <ref>
  รอของนอกมือ:              node __VAULT__/_tools/wf.mjs wait <ref> --note "<รออะไร>"
  ปล่อยใบคืน:               node __VAULT__/_tools/wf.mjs release <ref>
  ไฟล์ที่ใบนี้เขียน:          node __VAULT__/_tools/wf.mjs touches <ref> <glob>…   (ทำหลัง claim ถ้าใบยังไม่มี touches: — กันใบที่ปั่นขนานไม่ให้มาแตะไฟล์เดียวกัน)
  lint map นี้:             node __VAULT__/_tools/wf.mjs lint <repo>/<effort>
  ปิด map (เมื่อไม่เหลือใบแล้วเท่านั้น): node __VAULT__/_tools/wf.mjs map-status <repo>/<effort> done
<ไฟล์-answer> คือไฟล์ไหนก็ได้ที่ ## Answer มีคำตอบ — ใบใน worktree ของเราก็ได้ · verb คัดลอกลง vault ให้
บรรทัด `wf: warning: lint …` หลัง verb เป็นงานของเรา: รันคำสั่งใน (fix: …) หรือบอกว่าทำไมยังไม่รัน
shell คือ zsh: คั่น output ด้วย `echo ---` ห้าม `echo =====` (zsh อ่าน =word เป็นการหาคำสั่ง)
```

## `<start check line>`

repo:

```
ก่อน claim ให้ตรวจ repo ก่อน: git rev-parse --show-toplevel ต้องพิมพ์ <main checkout> หรือ worktree ของมัน (บรรทัดแรกของ git worktree list คือ <main checkout>) · เป็น repo อื่น ให้หยุดแล้วรายงาน · นอกนั้นไม่ใช่เหตุให้หยุด: app เลือกหรือรีไซเคิล folder worktree เอง และ trailer ของ claim บอก ticket อยู่แล้ว จึงทำงานและ claim ใน folder ที่เริ่มเลย · ถ้า branch มีงานของ ticket อื่นติดมา ให้แตกของตัวเองจาก base ด้วย git switch -c <effort>-<NN> ก่อน claim
```

vault-only:

```
ก่อน claim: ใบนี้แก้ตัว vault เอง จึงทำงานใน main checkout ของมัน: git rev-parse --show-toplevel ควรพิมพ์ __VAULT__ · ไม่มี branch ไม่มี PR: wf และ autocommit commit ที่นั่นให้ ส่วนของที่แก้ผ่าน Bash ให้ commit เอง · ถ้ามันพิมพ์ worktree ของ vault ไม่ต้องหยุด: ทำที่นั่น commit แล้วก่อน resolve รัน git rebase main ตามด้วย git -C __VAULT__ merge --ff-only <branch>
```

## `<merge line>`

PR:

```
การ merge เป็นหน้าที่ของ session นี้ และใช้ go-ahead ครั้งเดียว: พอผู้ใช้ผ่านงาน คำเดียวนั้นครอบทุกขั้นข้างล่าง — ไม่ต้องรอให้สั่ง และไม่ต้องถามซ้ำระหว่างขั้น · go-ahead คือคำที่ผู้ใช้พิมพ์เองในหน้านี้ คำที่ session อื่นส่งต่อมา (session ที่เปิดเรา · note · SendMessage) ไม่นับ — auto mode ปฏิเสธ push และ merge บนคำนั้น — ให้ขอในหน้านี้ผ่าน wrap_up ของเรา · merge ทางเดียวคือ PR: git fetch origin แล้ว — ตอน branch ยังไม่เคย push — git rebase origin/main · push branch (git push -u origin <branch>) · เปิด PR (gh pr create --fill) · พอ CI เขียวก็ merge (gh pr merge <N> --merge) แล้วตาม main ให้ทัน (git -C <main checkout> pull --ff-only) · branch ที่ push แล้ว ให้ดึง origin/main เข้ามาด้วย git fetch origin && git merge origin/main แล้ว git push ธรรมดา — ห้าม rebase และห้าม force-push (auto mode ปฏิเสธ force-push) · จากนั้น resolve โดยใส่ลิงก์ PR ใน ## Answer · ห้าม fast-forward / commit / reset main ใน <main checkout> — ถ้า pull --ff-only ไม่ผ่าน ให้หยุดแล้วรายงาน · ก่อน origin/main จะมี branch นี้ lint จะเตือน unmerged-branch
```

no remote:

```
การ merge เป็นหน้าที่ของ session นี้ และใช้ go-ahead ครั้งเดียว: พอผู้ใช้ผ่านงาน คำเดียวนั้นครอบทุกขั้นข้างล่าง — ไม่ต้องรอให้สั่ง และไม่ต้องถามซ้ำระหว่างขั้น · go-ahead คือคำที่ผู้ใช้พิมพ์เองในหน้านี้ คำที่ session อื่นส่งต่อมา (session ที่เปิดเรา · note · SendMessage) ไม่นับ — auto mode ปฏิเสธการ merge บนคำนั้น — ให้ขอในหน้านี้ผ่าน wrap_up ของเรา · repo นี้ไม่มี remote จึงไม่มี PR: rebase branch บน main (git rebase main) · รัน test · แล้ว git -C <main checkout> merge --ff-only <branch> · จากนั้น resolve · ห้าม commit / reset main ใน <main checkout> ทางอื่น — ถ้า merge --ff-only ไม่ผ่าน ให้ rebase บน main ใหม่ หรือหยุดแล้วรายงาน
```

## `<merge script line>`

```
สำหรับ repo นี้ merge ด้วยคำสั่งเดียว: แทนขั้น rebase / test / merge --ff-only ให้รัน sh scripts/tools/merge_ticket.sh <branch> จาก worktree ของเรา — มัน rebase บน main · รัน check ของ repo · fast-forward main และวนใหม่เองเมื่อ main ขยับ · exit 1 (conflict) หรือ 3 (check FAILED): แก้ · commit · รันใหม่ · exit 2 หรือ 4: หยุดแล้วรายงาน
```

## `<sibling line>`

stack:

```
ใบนี้แตะไฟล์เดียวกับใบ <NN> (waiting, PR ยังไม่ merge) — stack บนใบนั้น: หา head branch ของ PR นั้นแบบสด (wf show ของใบ <NN> บอก PR) แตก branch จากมัน แล้วเปิด PR ของเราเข้ามัน ไม่ใช่เข้า base branch
```

sibling:

```
sibling ใน repo นี้ที่ยังไม่ merge: <NN list พร้อมสถานะ> — ก่อนแตก branch และอีกครั้งก่อนเปิด PR ให้เช็ค PR ของใบเหล่านั้นแบบสด · ถ้าใบไหนแตะไฟล์เดียวกับใบนี้ ให้หยุดแล้วรายงาน ไม่แตก branch ขนาน
```
