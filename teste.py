"""
Gera uma base (CSV + GeoJSON) com coordenadas de hospitais regionais do RN.
Uso: python gerar_hospitais_rn.py
Dependências: requests, (opcional) tqdm
"""

import time
import csv
import json
import requests

# Lista inicial: nome, cidade, endereco (texto que será geocodificado), e fonte oficial
HOSPITAIS = [
     {
        "name": "Aeroporto Internacional de Natal – Governador Aluízio Alves",
        "icao": "SBSG",
        "iata": "NAT",
        "city": "São Gonçalo do Amarante",
        "address": "Av. Dr. Ruy Pereira dos Santos, 3100, São Gonçalo do Amarante, RN, Brasil",
        "lat": -5.76889,   # decimal aproximado
        "lon": -35.36639,
        "source": "dados públicos RN"
    },
    {
        "name": "Aeroporto de Caicó",
        "icao": "SNKK",
        "iata": None,
        "city": "Caicó",
        "address": "Rodovia RN-288, próximo ao Corpo de Bombeiros, Caicó, RN, Brasil",
        "lat": -6.43917,
        "lon": -37.07806,
        "source": "emsampa / GreatCircleMapper"
    },
    {
        "name": "Aeroporto de Ceará-Mirim",
        "icao": "SNOG",
        "iata": None,
        "city": "Ceará-Mirim",
        "address": "BR-406, Ceará-Mirim, RN, Brasil",
        "lat": -5.66139,
        "lon": -35.41361,
        "source": "emsampa / GreatCircleMapper"
    },
    {
        "name": "Aeroporto Augusto Severo",
        "icao": "SBNT",
        "iata": "NAT",
        "city": "Parnamirim",
        "address": "Rua Rio Xingu, Emaús, Parnamirim, RN, Brasil",
        "lat": -5.91139,
        "lon": -35.24719,
        "source": "rua CEP / publicações"
    },
    {
        "name": "Aeroporto Maxaranguape",
        "icao": "SNXX",
        "iata": None,
        "city": "Maxaranguape",
        "address": "Maxaranguape, RN, Brasil",
        "lat": -5.382,      # exemplo arredondado
        "lon": -35.5308,
        "source": "SkyVector"
    }
]

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "BaseHospitaisRN/1.0 (seu_email@exemplo.com)"  # substitua pelo seu contato

def geocode_address(address, limit=1, pause=1.1):
    """Consulta Nominatim e retorna (lat, lon) ou (None, None)."""
    params = {
        "q": address,
        "format": "json",
        "addressdetails": 0,
        "limit": limit
    }
    headers = {"User-Agent": USER_AGENT}
    try:
        resp = requests.get(NOMINATIM_URL, params=params, headers=headers, timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            if data:
                return float(data[0]["lat"]), float(data[0]["lon"])
    except Exception as e:
        print("Erro geocoding:", e)
    finally:
        time.sleep(pause)  # respeitar limites
    return None, None

def main():
    output_csv = "aeroportos_rn.csv"
    output_geojson = "aeroportos_rn.geojson"

    rows = []
    for h in HOSPITAIS:
        print("Geocodificando:", h["name"], "|", h["address"])
        lat, lon = geocode_address(h["address"])
        # se falhar, tenta com "nome, cidade, RN, Brasil"
        if lat is None:
            fallback = f"{h['name']}, {h['city']}, RN, Brasil"
            print(" Tentando fallback:", fallback)
            lat, lon = geocode_address(fallback)

        rows.append({
            "name": h["name"],
            "city": h["city"],
            "address": h["address"],
            "lat": lat if lat is not None else "",
            "lon": lon if lon is not None else "",
            "source": h.get("source", "")
        })

    # escreve CSV
    with open(output_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["name","city","address","lat","lon","source"])
        writer.writeheader()
        for r in rows:
            writer.writerow(r)
    print("CSV salvo em:", output_csv)

    # cria GeoJSON
    features = []
    for r in rows:
        if r["lat"] != "" and r["lon"] != "":
            features.append({
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [float(r["lon"]), float(r["lat"])]},
                "properties": {"name": r["name"], "city": r["city"], "address": r["address"], "source": r["source"]}
            })
    geo = {"type": "FeatureCollection", "features": features}
    with open(output_geojson, "w", encoding="utf-8") as f:
        json.dump(geo, f, ensure_ascii=False, indent=2)
    print("GeoJSON salvo em:", output_geojson)

if __name__ == "__main__":
    main()
