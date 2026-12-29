"""Arma public/extra/lugares.json: lo que la app muestra y el PDF no trae.

Sale de guia-camper-argentina/texto. Las oraciones marcadas [VERIFICAR] o [PENDIENTE], y las que hablan de las
fuentes en vez del lugar, no pasan a la app. Uso: python3 scripts/armar-extra.py
"""
import glob, json, os, re

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GUIA = os.path.join(APP, '..', 'guia-camper-argentina')
datos = {x['codigo']: x for f in sorted(glob.glob(f'{GUIA}/diseno/datos/*.json')) for x in json.load(open(f, encoding='utf-8'))}

DUDA = re.compile(r'VERIFICAR|PENDIENTE|\bfuentes?\b|[Nn]o encontramos|[Nn]o hay datos|listado|reseñas|[Vv]iajeros reportan|según la guía|figura en|directorio|ver (AUS|NOR|LIT|CUY|COR|AND|BSA)-|\bficha\b|publicad[oa]s?\b')
ABREV = re.compile(r'\b(Av|Dr|Dra|Gral|Cte|Sta|Sto|Ing|Tte|Cnel|aprox|km|hs|Tel|tel|N|N\.º|a\. ?C|d\. ?C|art|Pdte|St|Lic|Bv|Pje|Mail|min|máx|mín|etc)\.$')

def codigo(c):
    """En los textos la costa y los pueblos del sur llevan otra numeración."""
    m = re.fullmatch(r'(AUS-|BSA-P)(\d+)', c)
    if m and int(m[2]) >= 30:
        return f'{m[1]}{int(m[2]) - (18 if m[1] == "AUS-" else 15):02d}'
    return c

def oraciones(t):
    partes = []
    for p in re.split(r'(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¡¿"“*(])', t):
        if partes and ABREV.search(partes[-1]):
            partes[-1] += ' ' + p
        else:
            partes.append(p)
    return partes

def limpiar(t):
    t = re.sub(r'\[([^\]]+)\]\((https?[^)]+)\)', r'\1', t)
    ok = [o for o in oraciones(t.strip()) if not DUDA.search(o)]
    s = ' '.join(ok)
    s = re.sub(r'\*\*(.+?)\*\*', r'\1', s)
    s = re.sub(r'(?<!\w)[*_](.+?)[*_](?!\w)', r'\1', s)
    s = re.sub(r'~\s?(\d+(?: h|\s?h\b| horas?))', r'cerca de \1', s)
    s = re.sub(r'~\s?(?=\d)', 'unos ', s)
    s = re.sub(r'\s?—([^—]{2,80})—', r', \1,', s).replace(' — ', ': ').replace(',,', ',').replace(', ,', ',')
    s = re.sub(r'^(Tel|Mail|Av)\..*$', '', s) if len(s) < 90 else s
    return re.sub(r'\s+', ' ', s).strip()

def item(l):
    """- **Nombre** — detalle   o   - **Nombre:** detalle"""
    m = re.match(r'[-*]\s+\*\*(.+?):?\*\*\s*(?:\([^)]*\)\s*)?[:—–-]?\s*(.*)', l)
    if not m:
        s = limpiar(re.sub(r'^[-*]\s+', '', l))
        return {'t': s, 'x': ''} if s else None
    t = limpiar(m[1]).rstrip(':.')
    x = limpiar(m[2])
    if not t or DUDA.search(m[1]):
        return None
    if m[2] and not x:
        # La duda suele ser un teléfono o un horario: se rescata lo que está antes del primer punto.
        cabeza = re.split(r'(?<=[a-záéíóúñ0-9)])\.\s', m[2])[0]
        x = '' if DUDA.search(cabeza) else limpiar(cabeza)
    return {'t': t, 'x': (x[:1].upper() + x[1:]) if x else ''}

salida = {}
for f in sorted(glob.glob(f'{GUIA}/texto/[01]*.md')):
    for bloque in re.split(r'\n(?=## )', open(f, encoding='utf-8').read()):
        h = re.match(r'## ((?:NOR|LIT|CUY|COR|AND|AUS|BSA)-P?\d+) · (.+)', bloque)
        if not h:
            continue
        c = codigo(h[1])
        assert c in datos, c
        secciones = {}
        for s in re.split(r'\n(?=### )', bloque)[1:]:
            titulo, _, cuerpo = s.partition('\n')
            titulo = titulo[4:].strip()
            if titulo == 'En la camper':
                continue  # la versión del PDF ya está revisada
            cuerpo = re.split(r'\n\*\*(?:Fotos necesarias|Fuentes)|\n---', cuerpo)[0]
            lineas = [l.strip() for l in cuerpo.split('\n') if l.strip()]
            items = [i for i in (item(l) for l in lineas if re.match(r'[-*]\s', l)) if i]
            texto = ' '.join(x for x in (limpiar(l) for l in lineas if not re.match(r'[-*]\s', l)) if x)
            if texto or items:
                secciones[titulo] = {**({'texto': texto} if texto else {}), **({'items': items} if items else {})}
        salida[c] = secciones

assert set(salida) == set(datos), set(datos) ^ set(salida)
os.makedirs(f'{APP}/public/extra', exist_ok=True)
with open(f'{APP}/public/extra/lugares.json', 'w', encoding='utf-8') as fh:
    fh.write('{\n' + ',\n'.join(f'{json.dumps(c)}: {json.dumps(salida[c], ensure_ascii=False, separators=(",", ":"))}' for c in datos) + '\n}\n')
if __name__ == '__main__':
    from collections import Counter
    print(len(salida), 'lugares;', Counter(t for s in salida.values() for t in s).most_common(40))
