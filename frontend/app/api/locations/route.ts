import { NextResponse } from "next/server";
import { nearestKnownPlace, searchKnownPlaces, type KnownPlace } from "@/lib/places";

type NominatimResult = {
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
  class?: string;
  type?: string;
  addresstype?: string;
  address?: Record<string, string>;
};

const SETTLEMENT_TYPES = new Set([
  "city",
  "town",
  "village",
  "suburb",
  "hamlet",
  "neighbourhood",
  "municipality",
  "city_district",
  "locality",
  "borough",
  "quarter",
  "county",
]);

function locationUserAgent() {
  const configured = process.env.LOCATION_USER_AGENT?.trim() ?? "";
  if (configured && !/example\.com/i.test(configured)) return configured;
  return "WHERE2/1.0 (South African event guide)";
}

function mergePlaces(local: KnownPlace[], remote: KnownPlace[]) {
  const seen = new Set(local.map((place) => place.name.toLowerCase()));
  return [...local, ...remote.filter((place) => !seen.has(place.name.toLowerCase()))].slice(0, 8);
}

function isSettlement(result: NominatimResult) {
  return (
    result.class === "place" ||
    result.class === "boundary" ||
    SETTLEMENT_TYPES.has(result.type ?? "") ||
    SETTLEMENT_TYPES.has(result.addresstype ?? "")
  );
}

function settlementName(result: NominatimResult) {
  const address = result.address ?? {};
  const named = [
    address.suburb,
    address.city_district,
    address.town,
    address.city,
    address.village,
    address.municipality,
  ].find((part) => part?.trim());
  if (!isSettlement(result) && named) return named;
  return (
    result.name ||
    named ||
    address.city ||
    address.town ||
    address.village ||
    result.display_name.split(",")[0]
  );
}

function placeFromResult(result: NominatimResult): KnownPlace {
  const address = result.address ?? {};
  return {
    name: settlementName(result),
    label: result.display_name,
    lat: Number(result.lat),
    lng: Number(result.lon),
    country: address.country ?? "",
  };
}

function preferSettlements(results: NominatimResult[]) {
  const settlements = results.filter(isSettlement);
  return settlements.length > 0 ? settlements : results;
}

async function nominatimSearch(query: string, countryCode?: string) {
  const params = new URLSearchParams({
    format: "jsonv2",
    addressdetails: "1",
    limit: "8",
    q: query,
  });
  if (countryCode) params.set("countrycodes", countryCode);
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: {
      accept: "application/json",
      "user-agent": locationUserAgent(),
    },
    signal: AbortSignal.timeout(8_000),
    next: { revalidate: 3600 },
  });
  if (!response.ok) {
    console.error("OpenStreetMap geocoding returned an error.", { status: response.status, countryCode });
    return [] as NominatimResult[];
  }
  const result = (await response.json()) as NominatimResult[];
  return Array.isArray(result) ? result : [];
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = url.searchParams.get("lat");
  const lng = url.searchParams.get("lng");
  const query = url.searchParams.get("q")?.trim();
  const localMatches = query ? searchKnownPlaces(query) : [];
  if (lat && (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)))) {
    return NextResponse.json({ error: "Provide a place query or valid coordinates." }, { status: 400 });
  }
  if (!lat && !lng && (!query || query.length < 2)) {
    return NextResponse.json({ error: "Provide a place query or valid coordinates." }, { status: 400 });
  }

  try {
    if (lat && lng) {
      const endpoint = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=14&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
      const response = await fetch(endpoint, {
        headers: {
          accept: "application/json",
          "user-agent": locationUserAgent(),
        },
        signal: AbortSignal.timeout(8_000),
        next: { revalidate: 3600 },
      });
      if (!response.ok) {
        console.error("OpenStreetMap geocoding returned an error.", { status: response.status });
        const nearest = nearestKnownPlace(Number(lat), Number(lng));
        if (nearest) return NextResponse.json({ place: nearest });
        return NextResponse.json({ error: "Location service is temporarily unavailable." }, { status: 502 });
      }
      const result = (await response.json()) as NominatimResult;
      if (!result?.display_name || !result?.lat || !result?.lon) {
        const nearest = nearestKnownPlace(Number(lat), Number(lng));
        if (nearest) return NextResponse.json({ place: nearest });
        return NextResponse.json({ error: "Could not identify this location." }, { status: 404 });
      }
      const place = placeFromResult(result);
      if (place.country && place.country !== "South Africa") {
        const nearest = nearestKnownPlace(Number(lat), Number(lng));
        if (nearest) return NextResponse.json({ place: nearest });
      }
      return NextResponse.json({ place });
    }

    const southAfrica = preferSettlements(await nominatimSearch(query ?? "", "za"));
    let overseas: NominatimResult[] = [];
    if (southAfrica.length < 8) {
      await new Promise((resolve) => setTimeout(resolve, 1_100));
      const world = preferSettlements(await nominatimSearch(query ?? ""));
      const seen = new Set(southAfrica.map((result) => result.display_name));
      overseas = world.filter(
        (result) => (result.address?.country ?? "") !== "South Africa" && !seen.has(result.display_name),
      );
    }
    const places = mergePlaces(localMatches, [...southAfrica, ...overseas].map(placeFromResult)).filter(
      (place) => Number.isFinite(place.lat) && Number.isFinite(place.lng),
    );
    const ranked = [
      ...places.filter((place) => place.country === "South Africa"),
      ...places.filter((place) => place.country !== "South Africa"),
    ];
    if (ranked.length === 0) {
      return NextResponse.json({ error: "No matching South African places found." }, { status: 404 });
    }
    return NextResponse.json({ places: ranked.slice(0, 8) });
  } catch (error) {
    console.error("OpenStreetMap geocoding request failed.", error);
    if (localMatches.length > 0) return NextResponse.json({ places: localMatches });
    const nearest = lat && lng ? nearestKnownPlace(Number(lat), Number(lng)) : null;
    if (nearest) return NextResponse.json({ place: nearest });
    return NextResponse.json({ error: "Location service is temporarily unavailable." }, { status: 502 });
  }
}
