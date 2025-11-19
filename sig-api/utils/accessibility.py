import pandas as pd
from geopy.distance import distance as geodist

municipios = pd.DataFrame([
    {"nome": "Natal", "lat": -5.79448, "lon": -35.211},
    {"nome": "Mossoró", "lat": -5.187, "lon": -37.344},
    {"nome": "Caicó", "lat": -6.45, "lon": -37.1},
])

def calcular_acessibilidade(service_type):
    file_map = {
        "hospitais": "./data/hospitais_regionais_rn.csv",
        "aeroportos": "./data/aeroportos_rn.csv",
        "universidades": "./data/universidades_rn.csv",
    }
    df = pd.read_csv(file_map[service_type])

    resultados = []
    for _, mun in municipios.iterrows():
        dists = [
            geodist((mun.lat, mun.lon), (row["lat"], row["lon"])).km
            for _, row in df.iterrows()
        ]
        media = min(dists) if dists else None
        indice = max(0, 1 - (media / 10)) if media else 0
        resultados.append({
            "municipio": mun.nome,
            "distancia_km": round(media, 2),
            "indice": round(indice, 2),
        })

    return resultados
