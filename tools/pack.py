"""Pack game/assets/models/**/*.glb into game/pack/<name>.json (base64) for hosts that cannot serve .glb files."""
import base64, glob, json, os
root = os.path.join(os.path.dirname(__file__), '..', 'game')
os.makedirs(os.path.join(root, 'pack'), exist_ok=True)
for f in glob.glob(os.path.join(root, 'assets/models/*/*.glb')):
    name = os.path.basename(f)[:-4]
    json.dump({'glb': base64.b64encode(open(f, 'rb').read()).decode()}, open(os.path.join(root, 'pack', name + '.json'), 'w'))
