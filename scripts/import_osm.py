#!/usr/bin/env python3
"""Convert an OSM 0.6 XML extract into CityForge's reusable tile format."""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import urllib.request
import xml.etree.ElementTree as ET

TILE = 126
RADIUS = 6371008.8
DEFAULT_BBOX = "121.5012,25.0383,121.51112,25.0473"
ROAD_WIDTH = dict(motorway=22, trunk=20, primary=16, secondary=12, tertiary=10,
                  residential=7, unclassified=7, service=4, living_street=5,
                  pedestrian=5, footway=2, path=1.5, cycleway=2.5, steps=2,
                  track=3, road=5)


def tags(element):
    return {tag.get('k'): tag.get('v') for tag in element.findall('tag')}


def number(value):
    try:
        value = (value or '').strip().lower()
        meters = float(value[:-2]) * 0.3048 if value.endswith('ft') else float(value.removesuffix('m'))
        return meters if math.isfinite(meters) and meters > 0 else None
    except ValueError:
        return None


def ring_area(ring):
    return sum(a[0]*b[1] - a[1]*b[0] for a, b in zip(ring, ring[1:] + ring[:1])) / 2


def contains(point, ring):
    x, z = point
    return sum((a[1] > z) != (b[1] > z) and
               x < (b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0]
               for a, b in zip(ring, ring[1:] + ring[:1])) % 2


def stitch(members, ways):
    remaining = [list(ways[ref][0]) for ref in members if ref in ways and len(ways[ref][0]) >= 2]
    rings = []
    while remaining:
        chain = remaining.pop(0)
        while chain[0] != chain[-1]:
            for i, edge in enumerate(remaining):
                if chain[-1] == edge[-1]:
                    edge = edge[::-1]
                if chain[-1] == edge[0]:
                    chain.extend(edge[1:])
                    remaining.pop(i)
                    break
            else:
                break
        if len(chain) > 3 and chain[0] == chain[-1]:
            rings.append(chain)
    return rings


def clip(a, b, bounds):
    x, z = a
    dx, dz = b[0]-x, b[1]-z
    if not (dx or dz):
        return None
    start, end = 0, 1
    for p, q in [(-dx, x-bounds[0]), (dx, bounds[2]-x),
                 (-dz, z-bounds[1]), (dz, bounds[3]-z)]:
        if not p:
            if q < 0:
                return None
            continue
        if p < 0:
            start = max(start, q/p)
        else:
            end = min(end, q/p)
    if start >= end:
        return None
    return [[round(x+t*dx, 2), round(z+t*dz, 2)] for t in (start, end)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bbox', default=DEFAULT_BBOX, help='west,south,east,north')
    parser.add_argument('--input', type=Path, default=Path('data/ximen.osm'))
    parser.add_argument('--output', type=Path, default=Path('public/city'))
    parser.add_argument('--download', action='store_true')
    args = parser.parse_args()
    west, south, east, north = map(float, args.bbox.split(','))
    if not (-180 <= west < east <= 180 and -85 <= south < north <= 85):
        parser.error('Invalid bbox')
    url = f'https://api.openstreetmap.org/api/0.6/map?bbox={args.bbox}'
    if args.download:
        request = urllib.request.Request(url, headers={'User-Agent': 'CityForge-Engine/0.1 (OSM extract)'})
        args.input.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
        ET.fromstring(raw)
        args.input.write_bytes(raw)
    raw = args.input.read_bytes()
    root = ET.fromstring(raw)
    actual = root.find('bounds')
    if actual is None or any(abs(float(actual.get(key))-value) > 1e-7 for key, value in
                             zip(('minlon','minlat','maxlon','maxlat'), (west,south,east,north))):
        parser.error('The input extract bounds must match --bbox')

    lat0, lon0 = (south+north)/2, (west+east)/2
    y_scale = math.pi * RADIUS / 180
    x_scale = y_scale * math.cos(math.radians(lat0))

    def project(lat, lon):
        return [round((lon-lon0)*x_scale, 2), round((lat0-lat)*y_scale, 2)]

    bounds = project(north, west) + project(south, east)
    xmin, zmin, xmax, zmax = bounds
    cols, rows = math.ceil((xmax-xmin)/TILE), math.ceil((zmax-zmin)/TILE)
    tiles = {f'{i}-{j}': {'b': [], 'r': [], 't': []} for j in range(rows) for i in range(cols)}
    counts = Counter()
    overview = []

    def tile(x, z):
        col = min(cols-1, max(0, math.floor((x-xmin)/TILE)))
        row = min(rows-1, max(0, math.floor((z-zmin)/TILE)))
        return tiles[f'{col}-{row}']

    points, ways = {}, {}
    for node in root.iter('node'):
        if node.get('lat') is None:
            continue
        point = project(float(node.get('lat')),float(node.get('lon')))
        points[node.get('id')] = point
        if (xmin <= point[0] <= xmax and zmin <= point[1] <= zmax and
                tags(node).get('natural') == 'tree'):
            tile(*point)['t'].append(point)
            counts['trees'] += 1
    for way in root.iter('way'):
        ways[way.get('id')] = ([node.get('ref') for node in way.findall('nd')], tags(way))

    def ring(refs):
        if any(ref not in points for ref in refs):
            return []
        result = [points[ref] for ref in refs[:-1]]
        result = [p for i,p in enumerate(result) if p != result[i-1]]
        return result if len(result) >= 3 and abs(ring_area(result)) >= 1 else []

    def building(outer, holes, props, id_):
        if not outer:
            return
        bx0, bx1 = min(p[0] for p in outer), max(p[0] for p in outer)
        bz0, bz1 = min(p[1] for p in outer), max(p[1] for p in outer)
        if bx1 < xmin or bx0 > xmax or bz1 < zmin or bz0 > zmax:
            return
        levels = number(props.get('building:levels'))
        height = number(props.get('height'))
        mode = 'height' if height else 'levels' if levels else 'estimated'
        base = number(props.get('min_height')) or 0
        seed = int(hashlib.sha256(id_.encode()).hexdigest()[:8], 16)
        fallback = 4 + 3 * (seed % 5)
        if props.get('building') in {'shed', 'garage', 'roof', 'hut'}:
            fallback = 3.2
        height = round(min(420, height or (levels*3.15 if levels else fallback)),2)
        base = min(height-0.5,base) if height > 0.5 else 0
        tile((bx0+bx1)/2,(bz0+bz1)/2)['b'].append([id_, outer, holes, height, seed % 12, base])
        counts['buildings'] += 1
        counts[mode] += 1

    relation_ways = set()
    for relation in root.iter('relation'):
        props = tags(relation)
        if props.get('type') != 'multipolygon' or props.get('building') in (None, 'no'):
            continue
        members = [m for m in relation.findall('member') if m.get('type') == 'way']
        outer_refs = [m.get('ref') for m in members if m.get('role') in ('outer','')]
        inner_refs = [m.get('ref') for m in members if m.get('role') == 'inner']
        outers = [r for r in map(ring, stitch(outer_refs,ways)) if r]
        inners = [r for r in map(ring, stitch(inner_refs,ways)) if r]
        for index, outer in enumerate(outers):
            building(outer, [inner for inner in inners if contains(inner[0],outer)],
                     props, f'r{relation.get("id")}:{index}')
        if outers:
            relation_ways.update(outer_refs)

    named_roads = []
    for id_, (refs, props) in ways.items():
        if id_ not in relation_ways and len(refs) >= 4 and refs[0] == refs[-1] and props.get('building') not in (None,'no'):
            building(ring(refs), [], props, f'w{id_}')
        kind = props.get('highway')
        if kind not in ROAD_WIDTH or props.get('tunnel') not in (None,'no') or props.get('location') == 'underground':
            continue
        width = min(38, number(props.get('width')) or ROAD_WIDTH[kind])
        elevated = props.get('bridge') not in (None,'no')
        if elevated:
            counts['skippedBridgeWays'] += 1
            continue
        tier = 2 if kind in {'motorway','trunk','primary','secondary','tertiary'} else 1 if width >= 4 else 0
        offset = 0.0
        for a, b in zip(refs, refs[1:]):
            if a not in points or b not in points:
                continue
            piece = clip(points[a],points[b], bounds)
            if not piece:
                continue
            start, end = piece
            length = math.dist(start,end)
            chunks = max(1,math.ceil(length/30))
            for i in range(chunks):
                p, q = [[round(start[j]+t*(end[j]-start[j]),2) for j in range(2)]
                        for t in (i/chunks, (i+1)/chunks)]
                if p == q:
                    continue
                tile((p[0]+q[0])/2,(p[1]+q[1])/2)['r'].append(
                    [p,q,width,tier,round(offset + i*length/chunks,2),int(id_) % 97])
                counts['roadSegments'] += 1
                if tier:
                    named_roads.append(((p[0]+q[0])/2,(p[1]+q[1])/2))
            offset += length
            if tier:
                overview.append([*start,*end,tier])
    if not counts['buildings'] or not counts['roadSegments']:
        raise SystemExit('No usable buildings or roads in extract')

    launch_points = {'西門町': (25.04377,121.50726), '西門紅樓': (25.04228,121.50665),
                     '北門一帶': (25.04642,121.51015)}
    if args.bbox != DEFAULT_BBOX:
        launch_points = {'起點': (lat0,lon0)}
    starts = []
    for name, coordinates in launch_points.items():
        target = project(*coordinates)
        candidates = named_roads or [tuple(seg[0]) for cell in tiles.values() for seg in cell['r']]
        point = min(candidates, key=lambda p: math.dist(target,p))
        starts.append({'name':name,'point':[round(c,2) for c in point]})

    out = args.output
    out.mkdir(parents=True, exist_ok=True)
    for stale in out.glob('tile-*.json'):
        stale.unlink()
    def write(name, value):
        (out/name).write_text(json.dumps(value, ensure_ascii=False, separators=(',',':'))+'\n', encoding='utf-8')
    for id_, payload in tiles.items():
        write(f'tile-{id_}.json', payload)
    payload = {
        'version': 1, 'label': '臺北・西門町' if args.bbox == DEFAULT_BBOX else 'OpenStreetMap',
        'bounds': bounds, 'bbox': [west,south,east,north], 'origin': [lon0,lat0],
        'areaKm2': round((xmax-xmin)*(zmax-zmin)/1e6,3),
        'tileSize': TILE, 'cols': cols, 'rows': rows, 'starts': starts,
        'source': url, 'attribution': '© OpenStreetMap contributors',
        'license': 'https://opendatacommons.org/licenses/odbl/1-0/',
        'rawSha256':hashlib.sha256(raw).hexdigest(), 'counts':dict(counts)
    }
    write('manifest.json', payload)
    write('overview.json', overview)
    print(json.dumps(payload, ensure_ascii=False,indent=2))


if __name__ == '__main__':
    main()
