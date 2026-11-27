"""Distance from the ASHA to a house. One socket, several providers.
OPEN FOR EXTENSION: add a class and register() it; the rest of the app asks for 'a distance' and does not care how it is made.
- straight_line: great-circle distance times nothing. Approximate. Real paths are longer.
- demo_paths: shortest walk along a MADE-UP path network (data/demo_paths.json). Demo only, always labelled.
- A real routing engine on open map data is NOT built. Whether open map data covers real village footpaths is UNVERIFIED."""
import heapq, json, math
from pathlib import Path

WALK_M_PER_MIN = 75  # about 4.5 km/h, an assumption
PROVIDERS = {}
DEMO_GRAPH = Path(__file__).resolve().parents[2] / 'data' / 'demo_paths.json'


def haversine(a, b):
    (la1, lo1), (la2, lo2) = a, b
    p1, p2 = math.radians(la1), math.radians(la2)
    dp, dl = p2 - p1, math.radians(lo2 - lo1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def register(cls):
    PROVIDERS[cls.name] = cls()
    return cls


class Provider:
    name = ''
    label = ''

    def between(self, a, b):
        """a and b are (lat, lon). Returns {'metres': int, 'minutes': int, 'method': name, 'label': text}."""
        raise NotImplementedError

    def _out(self, metres):
        return {'metres': int(round(metres)), 'minutes': max(1, int(round(metres / WALK_M_PER_MIN))), 'method': self.name, 'label': self.label}


@register
class StraightLine(Provider):
    name, label = 'straight_line', 'approx. straight line'

    def between(self, a, b):
        return self._out(haversine(a, b))


@register
class DemoPaths(Provider):
    name, label = 'demo_paths', 'demo map'

    def __init__(self):
        self._g = None

    def graph(self):
        if self._g is None:
            d = json.loads(DEMO_GRAPH.read_text(encoding='utf-8'))
            self._g = ({n['id']: (n['lat'], n['lon']) for n in d['nodes']},
                       {})
            for e in d['edges']:
                w = haversine(self._g[0][e[0]], self._g[0][e[1]])
                self._g[1].setdefault(e[0], []).append((e[1], w))
                self._g[1].setdefault(e[1], []).append((e[0], w))
        return self._g

    def _snap(self, pt):
        nodes, _ = self.graph()
        nid = min(nodes, key=lambda k: haversine(pt, nodes[k]))
        return nid, haversine(pt, nodes[nid])

    def between(self, a, b):
        nodes, adj = self.graph()
        (sa, da), (sb, db_) = self._snap(a), self._snap(b)
        dist, heap = {sa: 0.0}, [(0.0, sa)]
        while heap:
            d, n = heapq.heappop(heap)
            if n == sb:
                break
            if d > dist.get(n, 1e18):
                continue
            for m, w in adj.get(n, []):
                if d + w < dist.get(m, 1e18):
                    dist[m] = d + w
                    heapq.heappush(heap, (d + w, m))
        if sb not in dist:
            return StraightLine().between(a, b)  # not connected: fall back, still labelled approximate
        return self._out(da + dist[sb] + db_)


def get(name):
    return PROVIDERS.get(name) or PROVIDERS['straight_line']


def sorted_houses(provider_name, here, houses):
    """houses: list of dicts with lat, lon, optional walk_minutes. Houses with no pin go last, never guessed."""
    p, out = get(provider_name), []
    for h in houses:
        if h.get('lat') is None or h.get('lon') is None:
            out.append({**h, 'distance': None})
            continue
        d = p.between(here, (h['lat'], h['lon']))
        if h.get('walk_minutes'):
            d = {**d, 'minutes': int(h['walk_minutes']), 'minutes_by': 'asha'}
        out.append({**h, 'distance': d})
    out.sort(key=lambda h: (h['distance'] is None, h['distance']['metres'] if h['distance'] else 0))
    return out
