from flask import Flask, jsonify
from flask_cors import CORS
import pandas as pd
import requests
import unicodedata
import math

app = Flask(__name__)
CORS(app)

bases = {
    "hospitais": pd.read_csv("./data/hospitais_regionais_rn.csv"),
    "aeroportos": pd.read_csv("./data/aeroportos_rn.csv"),
    "universidades": pd.read_csv("./data/universidades_rn.csv"),
}

GEOJSON_URL = "https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-24-mun.json"

def _normalize(text: str) -> str:
    if text is None:
        return ""
    return (
        unicodedata.normalize("NFKD", str(text))
        .encode("ascii", "ignore")
        .decode()
        .strip()
        .upper()
    )

# ------------------------------------------------------------
# Extrai um centróide a partir de uma estrutura de coordenadas
# GeoJSON (que pode ser Point, Polygon, MultiPolygon etc).
# A função "collect" faz a varredura recursiva da lista de
# coordenadas e acumula pontos (lon, lat). Em seguida é
# calculada a média aritmética simples (lon médio, lat médio).
# Retorna (lat, lon) ou None se não houver pontos válidos.
# ------------------------------------------------------------
def _centroid_from_coords(coords_list):
    pts = []
    def collect(lst):
        for item in lst:
            if isinstance(item[0], (float, int)):
                pts.append(item)
            else:
                collect(item)
    collect(coords_list)
    if not pts:
        return None
    # GeoJSON is [lon, lat]
    avg_lon = sum(p[0] for p in pts) / len(pts)
    avg_lat = sum(p[1] for p in pts) / len(pts)
    return (avg_lat, avg_lon)

# ------------------------------------------------------------
# Carrega o GeoJSON externo (lista de municípios) e monta dois
# dicionários:
# - coords_map: chave = nome normalizado -> (lat, lon)
# - name_map:  chave = nome normalizado -> nome original (legível)
#
# A função tenta obter coordenadas diretamente de geometrias do
# GeoJSON; para polígonos usa o centróide calculado mais acima.
# Em caso de erro de rede, há um fallback com alguns pontos.
# ------------------------------------------------------------
def load_geojson_coords(url=GEOJSON_URL):
    coords_map = {}
    name_map = {}
    try:
        resp = requests.get(url, timeout=10)
        resp.raise_for_status()
        data = resp.json()
        features = data.get("features", [])
        for feat in features:
            props = feat.get("properties", {}) or {}
            name = (
                props.get("name")
                or props.get("NAME")
                or props.get("nome")
                or props.get("NM_MUN")
                or props.get("municipio")
            )
            if not name:
                continue
            geom = feat.get("geometry", {}) or {}
            gtype = geom.get("type")
            coords = geom.get("coordinates")
            if gtype == "Point" and isinstance(coords, (list, tuple)) and len(coords) >= 2:
                lat, lon = coords[1], coords[0]
            elif coords:
                cent = _centroid_from_coords(coords)
                if cent is None:
                    continue
                lat, lon = cent
            else:
                continue
            nk = _normalize(name)
            coords_map[nk] = (lat, lon)
            name_map[nk] = name
    except Exception:
        coords_map = {
            _normalize("Natal"): (-5.79448, -35.211),
            _normalize("Mossoró"): (-5.187, -37.344),
            _normalize("Caicó"): (-6.45441, -37.1068),
        }
        name_map = {k: k for k in coords_map.keys()}
    return coords_map, name_map

COORDS, COORDS_NAME = load_geojson_coords()

# ------------------------------------------------------------
# Distância entre duas coordenadas (em km) usando a fórmula de
# Haversine. R é o raio médio da Terra em km.
# Entrada/saída em graus; conversões internas para radianos.
# ------------------------------------------------------------
def _haversine_km(a_lat, a_lon, b_lat, b_lon):
    R = 6371.0088
    lat1 = math.radians(a_lat)
    lat2 = math.radians(b_lat)
    dlat = lat2 - lat1
    dlon = math.radians(b_lon - a_lon)
    a = math.sin(dlat/2)**2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon/2)**2
    return R * 2 * math.asin(math.sqrt(a))

@app.route("/api/acessibilidade/<servico>")
def acessibilidade(servico):
    if servico not in bases:
        return jsonify({"error": "Serviço inválido"}), 400

    df = bases[servico].copy()

    def find_municipio_column(df):
        norm_map = { _normalize(c): c for c in df.columns }
        candidates = ["MUNICIPIO", "MUN", "MUNICÍPIO", "NOME", "NOME_MUNICIPIO", "CITY", "CIDADE", "MUNICIPALITY"]
        for cand in candidates:
            if cand in norm_map:
                return norm_map[cand]
        for k, orig in norm_map.items():
            if "MUN" in k or "CIDADE" in k or "CITY" in k:
                return orig
        return None

    municipio_col = find_municipio_column(df)
    if municipio_col is None:
        return jsonify({
            "error": "Coluna de município não encontrada no dataset",
            "available_columns": list(df.columns)
        }), 500

    # ------------------------------------------------------------
    # Detecta possíveis colunas de latitude/longitude no dataset.
    # Se presentes, serão usadas as coordenadas dos pontos de
    # serviço; senão, tentamos mapear por nome do município usando
    # o dicionário COORDS (carregado do GeoJSON).
    # ------------------------------------------------------------
    norm_cols = { _normalize(c): c for c in df.columns }
    lat_col = None
    lng_col = None
    for cand in ["LAT", "LATITUDE", "LATITUDE_DEC"]:
        if cand in norm_cols:
            lat_col = norm_cols[cand]
            break
    for cand in ["LON", "LONG", "LONGITUDE", "LON_DEC"]:
        if cand in norm_cols:
            lng_col = norm_cols[cand]
            break

    service_points = []
    df["_mun_norm"] = df[municipio_col].astype(str).map(_normalize)
    if lat_col and lng_col:
        # usa lat/lon explícitos quando disponíveis; senão, fallback para COORDS
        for _, row in df.iterrows():
            try:
                lat = float(row[lat_col])
                lng = float(row[lng_col])
                service_points.append((lat, lng))
            except Exception:
                n = row["_mun_norm"]
                if n in COORDS:
                    service_points.append(COORDS[n])
    else:
        # sem colunas de coordenadas, mapeia por município usando COORDS
        for _, row in df.iterrows():
            n = row["_mun_norm"]
            if n in COORDS:
                service_points.append(COORDS[n])

    # ------------------------------------------------------------
    # Limpeza e deduplicação: filtra entradas inválidas, arredonda
    # coordinates para evitar duplicatas próximas e reconstrói a lista.
    # ------------------------------------------------------------
    service_points = [p for i, p in enumerate(service_points) if p and isinstance(p[0], (int, float)) and isinstance(p[1], (int, float))]
    service_points = list({(round(p[0],6), round(p[1],6)) for p in service_points})
    service_points = [(p[0], p[1]) for p in service_points]

    if not service_points:
        return jsonify({"error": "Não foi possível obter coordenadas dos pontos de serviço para cálculo."}), 500

    results = []
    # ------------------------------------------------------------
    # Para cada município conhecido em COORDS, calcula a menor
    # distância até qualquer ponto de serviço (varredura de pontos).
    # Armazena também se o município está presente na base original.
    # ------------------------------------------------------------
    for mun_norm, (mun_lat, mun_lng) in COORDS.items():
        min_d = None
        for s_lat, s_lng in service_points:
            try:
                d = _haversine_km(mun_lat, mun_lng, s_lat, s_lng)
            except Exception:
                d = None
            if d is None:
                continue
            if min_d is None or d < min_d:
                min_d = d
        results.append({
            "municipio": COORDS_NAME.get(mun_norm, mun_norm),
            "municipio_norm": mun_norm,
            "lat": mun_lat,
            "lng": mun_lng,
            "distancia_km": round(min_d, 3) if min_d is not None else None,
            "is_in_base": mun_norm in set(df["_mun_norm"].dropna().unique())
        })

    # ------------------------------------------------------------
    # Calcula um "índice" de acessibilidade normalizado:
    # indice = 1 - (distancia / distancia_maxima)
    # Comportamento:
    # - se distancia_km for None => indice = None
    # - se max_d == 0 => indice = 1.0 (todos no mesmo lugar)
    # - caso contrário, clampa o valor em [0,1] e arredonda.
    # ------------------------------------------------------------
    dists = [r["distancia_km"] for r in results if r["distancia_km"] is not None]
    max_d = max(dists) if dists else 0
    for r in results:
        if r["distancia_km"] is None:
            r["indice"] = None
        elif max_d == 0:
            r["indice"] = 1.0
        else:
            indice = 1 - (r["distancia_km"] / max_d)
            r["indice"] = round(max(0.0, min(1.0, indice)), 4)

    df = df.drop(columns=["_mun_norm"], errors="ignore")

    return jsonify(results)

if __name__ == "__main__":
    app.run(debug=True)