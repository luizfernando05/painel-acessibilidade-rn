'use client';

import { useState, useEffect } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { MapPin, Info, ArrowRight, ArrowLeft } from 'lucide-react';
import LeafletMap from './LeafletMap';

export default function MapView() {
  const [city, setCity] = useState('');
  const [serviceType, setServiceType] = useState('aeroportos');
  const [stage, setStage] = useState<number>(0);
  const [statsData, setStatsData] = useState<any[] | null>(null);
  const [municipios, setMunicipios] = useState<
    { name: string; code?: string; uf?: string }[]
  >([]);
  const [loadingMunicipios, setLoadingMunicipios] = useState(true);
  const [municipiosError, setMunicipiosError] = useState<string | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [nearestMunicipio, setNearestMunicipio] = useState<string | null>(null);
  const [nearestDistanceKm, setNearestDistanceKm] = useState<number | null>(
    null
  );
  const [mostIsolatedMunicipio, setMostIsolatedMunicipio] = useState<
    string | null
  >(null);
  const [mostIsolatedDistanceKm, setMostIsolatedDistanceKm] = useState<
    number | null
  >(null);

  // formata distância para exibição (m/ km)
  const formatDistance = (km?: number | null) => {
    if (km == null) return '—';
    if (km < 1) return `${Math.round(km * 1000)} m`;
    return `${km.toFixed(1)} km`;
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingStats(true);
    setStatsError(null);
    setNearestMunicipio(null);
    setMostIsolatedMunicipio(null);
    setNearestDistanceKm(null);
    setMostIsolatedDistanceKm(null);
    setStatsData(null);

    fetch(`http://127.0.0.1:5000/api/acessibilidade/${serviceType}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: any[]) => {
        if (cancelled) return;
        setStatsData(Array.isArray(data) ? data : []);
        const valid = Array.isArray(data)
          ? data.filter((d) => d && d.distancia_km != null)
          : [];
        if (valid.length === 0) {
          setStatsError('Sem dados disponíveis');
          setLoadingStats(false);
          return;
        }

        // município com menor distância (mais próximo)
        const min = valid.reduce((a, b) =>
          a.distancia_km! <= b.distancia_km! ? a : b
        );
        // município com maior distância (mais isolado)
        const max = valid.reduce((a, b) =>
          a.distancia_km! >= b.distancia_km! ? a : b
        );

        setNearestMunicipio(min.municipio || null);
        setNearestDistanceKm(min.distancia_km ?? null);
        setMostIsolatedMunicipio(max.municipio || null);
        setMostIsolatedDistanceKm(max.distancia_km ?? null);
        setLoadingStats(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Erro ao carregar estatísticas:', err);
        setStatsError('Erro ao carregar estatísticas');
        setLoadingStats(false);
      });

    return () => {
      cancelled = true;
    };
  }, [serviceType]);

  // monta rankings top5 usando statsData
  const top5MostIsolated = (statsData || [])
    .filter((d) => d && d.distancia_km != null)
    .slice()
    .sort((a, b) => b.distancia_km - a.distancia_km)
    .slice(0, 5);

  const top5Closest = (statsData || [])
    .filter((d) => d && d.distancia_km != null)
    .slice()
    .sort((a, b) => a.distancia_km - b.distancia_km)
    .slice(0, 5);

  const normalizeStr = (s?: string) =>
    (s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const selectedCityStat =
    statsData && city
      ? statsData.find(
          (d) => normalizeStr(String(d?.municipio)) === normalizeStr(city)
        )
      : null;

  useEffect(() => {
    const url =
      'https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-24-mun.json';

    let cancelled = false;

    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const features = Array.isArray(data.features) ? data.features : [];
        const mapped = features
          .map((f: any) => {
            const p = f.properties || {};
            const name =
              p.name ||
              p.nome ||
              p.NOME ||
              p.NAME ||
              p.municipio ||
              p.MUNICIPIO ||
              '';
            const code = String(
              p.id || p.codigo || p.codigo_ibge || f.id || ''
            );
            return { name: String(name).trim(), code };
          })
          .filter((m: any) => m.name && m.name.length > 0)
          .filter((m: any) => m.code.startsWith('24'))
          .sort((a: any, b: any) =>
            a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })
          );

        setMunicipios(mapped);
        setLoadingMunicipios(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Erro ao carregar municípios:', err);
        setMunicipiosError('Erro ao carregar municípios');
        setLoadingMunicipios(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex h-screen bg-gray-100">
      <aside className="w-[360px] border-r bg-white flex flex-col justify-between shadow-lg">
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <header>
            <h1 className="text-2xl font-bold text-gray-800 mb-1">
              Acessibilidade a Serviços Públicos
            </h1>
            <p className="text-sm text-gray-500">Rio Grande do Norte</p>
          </header>

          <section>
            <h2 className="text-sm font-semibold text-gray-600 mb-2">
              Selecione a Cidade
            </h2>
            <Select onValueChange={setCity}>
              <SelectTrigger className="w-full border-gray-300 focus:ring-2 focus:ring-indigo-500">
                <SelectValue placeholder="Escolha uma cidade" />
              </SelectTrigger>
              <SelectContent>
                {loadingMunicipios ? (
                  <SelectItem value="loading" disabled>
                    Carregando municípios...
                  </SelectItem>
                ) : municipiosError ? (
                  <SelectItem value="error" disabled>
                    {municipiosError}
                  </SelectItem>
                ) : municipios.length === 0 ? (
                  <SelectItem value="empty" disabled>
                    Nenhum município encontrado
                  </SelectItem>
                ) : (
                  municipios.map((m) => (
                    <SelectItem
                      key={m.code ?? m.name}
                      value={m.name}
                      title={m.name}
                    >
                      {m.name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-gray-600 mb-3">
              Tipo de Serviço
            </h2>
            <div className="grid grid-cols-1 gap-3">
              {['hospitais', 'aeroportos', 'universidades'].map((type) => (
                <label
                  key={type}
                  className={`flex items-center justify-between border rounded-lg px-3 py-2 cursor-pointer transition ${
                    serviceType === type
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                      : 'border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <span className="capitalize font-medium text-sm">{type}</span>
                  <input
                    type="radio"
                    name="service"
                    checked={serviceType === type}
                    onChange={() => setServiceType(type)}
                    className="accent-indigo-600"
                  />
                </label>
              ))}
            </div>
          </section>

          {city && (
            <section>
              <Card className="p-4 border-gray-200 hover:shadow-sm transition">
                <div className="flex justify-between items-center">
                  <div>
                    <p className="text-sm text-gray-500">Cidade selecionada</p>
                    <h3 className="text-2xl font-semibold text-indigo-700 mt-1">
                      {city}
                    </h3>
                  </div>
                  <div className="text-xs text-gray-400">Detalhes</div>
                </div>

                <div className="mt-3 space-y-2 text-sm text-gray-700">
                  <div>
                    <strong>Índice:</strong>{' '}
                    {selectedCityStat && selectedCityStat.indice != null
                      ? selectedCityStat.indice.toFixed(3)
                      : '—'}
                  </div>
                  <div>
                    <strong>Distância ao serviço mais próximo:</strong>{' '}
                    {selectedCityStat && selectedCityStat.distancia_km != null
                      ? formatDistance(selectedCityStat.distancia_km)
                      : '—'}
                  </div>
                  <div>
                    <strong>Presente na base de serviços:</strong>{' '}
                    {selectedCityStat
                      ? selectedCityStat.is_in_base
                        ? 'Sim'
                        : 'Não'
                      : '—'}
                  </div>
                </div>

                <div className="mt-4 flex gap-2">
                  <Button
                    className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700"
                    onClick={() => setCity('')}
                  >
                    Limpar seleção
                  </Button>
                </div>
              </Card>
            </section>
          )}

          <section className="space-y-4">
            {stage === 0 && !city ? (
              <>
                <Card className="p-4 border-gray-200 hover:shadow-sm transition">
                  <p className="text-sm text-gray-500">Serviço mais próximo</p>
                  <h3 className="text-2xl font-semibold text-indigo-700 mt-1">
                    {loadingStats
                      ? 'Carregando...'
                      : formatDistance(nearestDistanceKm)}
                  </h3>
                  <p className="text-xs text-gray-400 mt-1">
                    {loadingStats
                      ? ''
                      : nearestMunicipio
                      ? `Municipio: ${nearestMunicipio}`
                      : statsError || 'Valor não disponível'}
                  </p>
                </Card>

                <Card className="p-4 border-gray-200 hover:shadow-sm transition">
                  <div className="flex justify-between items-center">
                    <p className="text-sm text-gray-500">
                      Município mais isolado
                    </p>
                    <Info size={14} className="text-gray-400" />
                  </div>
                  <h3 className="text-lg font-semibold text-gray-800 mt-1">
                    {loadingStats
                      ? 'Carregando...'
                      : mostIsolatedMunicipio || '—'}
                  </h3>
                  <p className="text-xs text-gray-400">
                    {loadingStats
                      ? ''
                      : mostIsolatedDistanceKm != null
                      ? `Distância: ${formatDistance(mostIsolatedDistanceKm)}`
                      : 'Distância não disponível'}
                  </p>
                </Card>

                <Card className="p-4 border-gray-200 hover:shadow-sm transition">
                  <div className="flex justify-between items-center">
                    <p className="text-sm text-gray-500">
                      Município mais próximo
                    </p>
                    <MapPin size={14} className="text-gray-400" />
                  </div>
                  <h3 className="text-lg font-semibold text-gray-800 mt-1">
                    {loadingStats ? 'Carregando...' : nearestMunicipio || '—'}
                  </h3>
                  <p className="text-xs text-gray-400">
                    {loadingStats
                      ? ''
                      : nearestDistanceKm != null
                      ? `Distância: ${formatDistance(nearestDistanceKm)}`
                      : 'Distância não disponível'}
                  </p>
                </Card>
              </>
            ) : (
              <Card className="p-4 border-gray-200 hover:shadow-sm transition">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <p className="text-sm text-gray-500">
                      {stage === 1
                        ? 'Top 5 mais isoladas'
                        : 'Top 5 mais próximas'}
                    </p>
                    <h3 className="text-lg font-semibold text-gray-800 mt-1">
                      {stage === 1 ? 'Mais isoladas' : 'Mais próximas'}
                    </h3>
                  </div>
                  <div className="text-xs text-gray-400">
                    {stage === 1 ? '1 / 2' : '2 / 2'}
                  </div>
                </div>

                {loadingStats && !statsData ? (
                  <div className="text-sm text-gray-500">Carregando...</div>
                ) : statsError ? (
                  <div className="text-sm text-red-500">{statsError}</div>
                ) : (stage === 1 ? top5MostIsolated : top5Closest).length ===
                  0 ? (
                  <div className="text-sm text-gray-500">
                    Sem dados para ranking
                  </div>
                ) : (
                  <ol className="list-decimal list-inside space-y-2 text-sm">
                    {(stage === 1 ? top5MostIsolated : top5Closest).map(
                      (m: any, i: number) => (
                        <li key={m.municipio_norm ?? m.municipio ?? i}>
                          <div className="flex justify-between">
                            <div className="font-medium text-gray-800">
                              {m.municipio}
                            </div>
                            <div className="text-gray-500">
                              {formatDistance(m.distancia_km)}
                            </div>
                          </div>
                        </li>
                      )
                    )}
                  </ol>
                )}
              </Card>
            )}
          </section>
        </div>

        <div className="border-t border-gray-200 p-4">
          <div className="flex items-center justify-between gap-3">
            <Button
              className="flex-1 flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-gray-700 transition"
              disabled={stage === 0}
              onClick={() => setStage((s) => Math.max(0, s - 1))}
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
            </Button>

            <div className="text-center text-sm text-gray-600 w-36">
              {stage === 0
                ? 'Visão geral'
                : stage === 1
                ? 'Ranking: mais isoladas'
                : 'Ranking: mais próximas'}
            </div>

            <Button
              className="flex-1 flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 transition"
              disabled={
                stage === 2 ||
                (stage === 0 && (!statsData || statsData.length === 0))
              }
              onClick={() => {
                if (stage === 0) {
                  if (!statsData || statsData.length === 0) return;
                  setStage(1);
                } else if (stage === 1) {
                  setStage(2);
                }
              }}
            >
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </div>
      </aside>

      <main className="flex-1 relative">
        <LeafletMap city={city} serviceType={serviceType} />
      </main>
    </div>
  );
}
