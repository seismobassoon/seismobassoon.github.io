#!/usr/bin/env python3
"""Add Dropbox share links for course files (ebook, lecture notes, slides) to data/courses.json.

Same token as makeJsonScores.py. Usage (from the repo folder):
    export DROPBOX_TOKEN='...'
    python3 makeJsonCourses.py

Files live in shared_for_website/{ebook,polys,slides}. A key whose file is missing stays "".
Existing links are reused; nothing is written if any Dropbox call fails.
"""
import json, os, sys, urllib.request, urllib.error

ROOTS = [os.path.expanduser("~/IPGP Dropbox/nobuaki fuji/shared_for_website"),
         os.path.expanduser("~/Dropbox (IPGP)/shared_for_website")]
API_PREFIX = "/shared_for_website"            # path as seen by the Dropbox API
JSON_OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "courses.json")
FILES = {   # key in data/courses.json : file under shared_for_website/
    "ebook_pdf_fr": "ebook/Fuji_imagerie_sismologique_FR.pdf",
    "ebook_pdf_en": "ebook/Fuji_imagerie_sismologique_EN.pdf",
    "ebook_odt_fr": "ebook/Fuji_imagerie_sismologique_FR.odt",
    "ebook_odt_en": "ebook/Fuji_imagerie_sismologique_EN.odt",
    "pi_notes_fr": "polys/Probleme_inverse_poly_FR_brouillon.pdf",
    "pi_notes_en": "polys/Inverse_problems_notes_EN_draft.pdf",
    "pi_slides_s1": "slides/PI_2027_seance1_FR-EN.pdf",
    "pi_slides_s2": "slides/PI_2027_seance2_FR-EN.pdf",
    "tomo_L1": "slides/GlobalTomo_M2_L1.pdf", "tomo_L2": "slides/GlobalTomo_M2_L2.pdf",
    "tomo_L3": "slides/GlobalTomo_M2_L3.pdf", "tomo_L4": "slides/GlobalTomo_M2_L4.pdf",
    "tomo_L5": "slides/GlobalTomo_M2_L5.pdf",
}
# not on Dropbox: the Pluto version of the lab lives in the public flexOPT repository
FIXED = {"pi_pluto": "https://github.com/seismobassoon/flexOPT.jl/tree/HEAD/application/InverseLab"}

def api(endpoint, payload, token):
    req = urllib.request.Request("https://api.dropboxapi.com/2/sharing/" + endpoint, data=json.dumps(payload).encode(),
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r: return json.load(r), None
    except urllib.error.HTTPError as e: return None, e.read().decode(errors="replace")

def share_link(path, token):
    res, err = api("list_shared_links", {"path": path, "direct_only": True}, token)
    if err: raise RuntimeError(f"{path}: {err}")
    url = res["links"][0]["url"] if res["links"] else None
    if not url:
        res, err = api("create_shared_link_with_settings", {"path": path}, token)
        if err: raise RuntimeError(f"{path}: {err}")
        url = res["url"]
    return url.replace("dl=0", "raw=1")   # raw=1: opens the PDF in the browser

def main():
    token = os.environ.get("DROPBOX_TOKEN", "").strip()
    if not token: sys.exit("DROPBOX_TOKEN is not set (export DROPBOX_TOKEN='...').")
    root = next((r for r in ROOTS if os.path.isdir(r)), None)
    if not root: sys.exit("shared_for_website folder not found: " + " / ".join(ROOTS))
    data = json.load(open(JSON_OUT)) if os.path.exists(JSON_OUT) else {}
    for key, rel in FILES.items():
        if not os.path.exists(os.path.join(root, rel)):
            print(f"-- {key}: {rel} not found, left empty"); data.setdefault(key, ""); continue
        data[key] = share_link(f"{API_PREFIX}/{rel}", token); print(f"ok {key}")
    data.update(FIXED)
    with open(JSON_OUT, "w") as f: json.dump(data, f, indent=2, ensure_ascii=False)
    print("✅ data/courses.json written")

if __name__ == "__main__":
    try: main()
    except RuntimeError as e: sys.exit("Dropbox error, nothing written: " + str(e))
