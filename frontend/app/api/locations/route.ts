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

function finitePlace(place: KnownPlace | null): place is KnownPlace {
  return place !== null && Number.isFinite(place.lat) && Number.isFinite(place.lng);
}

const STREET_WORDS = new Set(["street", "st", "road", "rd", "drive", "dr", "avenue", "ave", "lane", "ln", "way", "close", "crescent", "cres", "boulevard", "blvd"]);

function isAddressQuery(query: string) {
  return /\d/.test(query) || STREET_WORDS.has(query.trim().split(/\s+/).at(-1)?.toLowerCase().replace(".", "") ?? "");
}

function editDistance(left: string, right: string) {
  const rows = Array.from({ length: left.length + 1 }, (_, index) => [index]);
  for (let column = 0; column <= right.length; column += 1) rows[0][column] = column;
  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      rows[row][column] = Math.min(rows[row - 1][column] + 1, rows[row][column - 1] + 1, rows[row - 1][column - 1] + cost);
    }
  }
  return rows[left.length][right.length];
}

function streetTokens(query: string) {
  return query
    .toLowerCase()
    .replace(/^\s*\d+[a-z]?\s+/, "")
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 2 && !STREET_WORDS.has(token));
}

function roadMatches(query: string, road: string) {
  const wanted = streetTokens(query);
  if (wanted.length === 0) return true;
  const parts = road.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return wanted.every((token) =>
    parts.some((part) => part.includes(token) || token.includes(part) || editDistance(token, part) <= 2),
  );
}

function addressVariants(query: string) {
  const variants = [query];
  if (/pher\b/i.test(query)) variants.push(query.replace(/pher\b/i, "phur"));
  if (/phur\b/i.test(query)) variants.push(query.replace(/phur\b/i, "pher"));
  return [...new Set(variants)];
}

function kmBetween(fromLat: number, fromLng: number, toLat: number, toLng: number) {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const latDelta = toRad(toLat - fromLat);
  const lngDelta = toRad(toLng - fromLng);
  const haversine =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(toRad(fromLat)) * Math.cos(toRad(toLat)) * Math.sin(lngDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

async function locationIqAddresses(
  query: string,
  near?: { lat: number; lng: number },
): Promise<KnownPlace[]> {
  const key = process.env.LOCATIONIQ_API_KEY?.trim();
  if (!key) return [];
  const collected: KnownPlace[] = [];
  for (const variant of addressVariants(query)) {
    const params = new URLSearchParams({
      key,
      q: variant,
      format: "json",
      addressdetails: "1",
      countrycodes: "za",
      limit: "5",
      normalizecity: "1",
    });
    if (near) {
      params.set("viewbox", `${near.lng - 0.45},${near.lat + 0.35},${near.lng + 0.45},${near.lat - 0.35}`);
      params.set("bounded", "0");
    }
    const response = await fetch(`https://us1.locationiq.com/v1/search?${params}`, {
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    if (!response.ok) {
      console.error("LocationIQ address search returned an error.", { status: response.status });
      continue;
    }
    const results = (await response.json()) as {
      place_id?: string;
      lat?: string;
      lon?: string;
      display_name?: string;
      address?: StreetAddress;
    }[];
    if (!Array.isArray(results)) continue;
    for (const result of results) {
      const lat = Number(result.lat);
      const lng = Number(result.lon);
      const address = result.address ?? {};
      const road = address.road || address.pedestrian || "";
      if (!result.display_name || !Number.isFinite(lat) || !Number.isFinite(lng) || !roadMatches(variant, road)) continue;
      collected.push({
        name: streetLabel(address, result.display_name),
        label: result.display_name,
        lat,
        lng,
        country: address.country || "South Africa",
        placeId: result.place_id ? `locationiq:${result.place_id}` : undefined,
      });
    }
  }
  const unique = collected.filter(
    (place, index) => collected.findIndex((item) => item.label === place.label) === index,
  );
  if (!near) return unique;
  return unique
    .filter((place) => kmBetween(near.lat, near.lng, place.lat, place.lng) <= 20)
    .sort(
      (left, right) =>
        kmBetween(near.lat, near.lng, left.lat, left.lng) - kmBetween(near.lat, near.lng, right.lat, right.lng),
    );
}

async function locationIqPlaces(query: string): Promise<KnownPlace[]> {
  const key = process.env.LOCATIONIQ_API_KEY?.trim();
  if (!key) return [];
  const params = new URLSearchParams({
    key,
    q: query,
    limit: "8",
    countrycodes: "za",
    dedupe: "1",
    normalizecity: "1",
  });
  const response = await fetch(`https://api.locationiq.com/v1/autocomplete?${params}`, {
    signal: AbortSignal.timeout(8_000),
    next: { revalidate: 3600 },
  });
  if (!response.ok) {
    console.error("LocationIQ search returned an error.", { status: response.status });
    return [];
  }
  const results = (await response.json()) as {
    place_id?: string;
    lat?: string;
    lon?: string;
    display_name?: string;
    display_place?: string;
    address?: { country?: string };
  }[];
  if (!Array.isArray(results)) return [];
  return results
    .map((result) => {
      const lat = Number(result.lat);
      const lng = Number(result.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      return {
        name: result.display_place || result.display_name?.split(",")[0] || "Place",
        label: result.display_name || result.display_place || "",
        lat,
        lng,
        country: result.address?.country || "South Africa",
        placeId: result.place_id ? `locationiq:${result.place_id}` : undefined,
      } satisfies KnownPlace;
    })
    .filter(finitePlace);
}

type StreetAddress = {
  house_number?: string;
  road?: string;
  pedestrian?: string;
  suburb?: string;
  neighbourhood?: string;
  city?: string;
  town?: string;
  village?: string;
  country?: string;
};

function streetLabel(address: StreetAddress, displayName: string) {
  const road = address.road || address.pedestrian;
  const number = address.house_number?.trim();
  if (number && road) return `${number} ${road}`;
  if (road) return road;
  const suburb = [address.suburb, address.neighbourhood, address.town, address.city, address.village].find(
    (part) => part && !/ward/i.test(part),
  );
  if (suburb) return suburb;
  const first = displayName.split(",")[0]?.trim() || "Near you";
  return /ward/i.test(first) ? "Near you" : first;
}

async function locationIqReverse(lat: string, lng: string): Promise<KnownPlace | null> {
  const key = process.env.LOCATIONIQ_API_KEY?.trim();
  if (!key) return null;
  const params = new URLSearchParams({
    key,
    lat,
    lon: lng,
    format: "json",
    addressdetails: "1",
    zoom: "18",
    normalizecity: "1",
  });
  const response = await fetch(`https://us1.locationiq.com/v1/reverse?${params}`, {
    signal: AbortSignal.timeout(8_000),
    next: { revalidate: 3600 },
  });
  if (!response.ok) {
    console.error("LocationIQ reverse lookup returned an error.", { status: response.status });
    return null;
  }
  const result = (await response.json()) as {
    place_id?: string;
    display_name?: string;
    address?: StreetAddress;
  };
  if (!result.display_name) return null;
  const address = result.address ?? {};
  return {
    name: streetLabel(address, result.display_name),
    label: result.display_name,
    lat: Number(lat),
    lng: Number(lng),
    country: address.country || "",
    placeId: result.place_id ? `locationiq:${result.place_id}` : undefined,
  };
}

type MapboxFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    feature_type?: string;
    full_address?: string;
    place_formatted?: string;
    mapbox_id?: string;
    coordinates?: { longitude?: number; latitude?: number };
    context?: {
      address?: { address_number?: string; street_name?: string; name?: string };
      street?: { name?: string };
      neighborhood?: { name?: string };
      locality?: { name?: string };
      place?: { name?: string };
      region?: { name?: string };
      country?: { name?: string };
    };
  };
};

function mapboxToken() {
  return (process.env.MAPBOX_ACCESS_TOKEN ?? "").trim().replace(/^["']|["']$/g, "");
}

function placeFromMapbox(feature: MapboxFeature): KnownPlace | null {
  const properties = feature.properties ?? {};
  const context = properties.context ?? {};
  const lng = properties.coordinates?.longitude ?? feature.geometry?.coordinates?.[0];
  const lat = properties.coordinates?.latitude ?? feature.geometry?.coordinates?.[1];
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  const street = context.address?.street_name || context.street?.name || "";
  const number = context.address?.address_number?.trim();
  const name = number && street ? `${number} ${street}` : properties.name || street || "Place";
  const area = [context.neighborhood?.name, context.locality?.name, context.place?.name, context.region?.name].filter(
    (part, index, parts): part is string => Boolean(part) && parts.indexOf(part) === index && !/ward/i.test(part),
  );
  return {
    name,
    label: properties.full_address || [name, properties.place_formatted || area.join(", ")].filter(Boolean).join(", "),
    lat,
    lng,
    country: context.country?.name || "South Africa",
    placeId: properties.mapbox_id ? `mapbox:${properties.mapbox_id}` : undefined,
  };
}

async function mapboxForward(params: URLSearchParams) {
  const token = mapboxToken();
  if (!token) return [] as MapboxFeature[];
  params.set("access_token", token);
  params.set("language", "en");
  const response = await fetch(`https://api.mapbox.com/search/geocode/v6/forward?${params}`, {
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) {
    console.error("Mapbox search returned an error.", { status: response.status });
    return [] as MapboxFeature[];
  }
  const body = (await response.json()) as { features?: MapboxFeature[] };
  return body.features ?? [];
}

async function mapboxPlaces(query: string, near?: { lat: number; lng: number }): Promise<KnownPlace[]> {
  if (!mapboxToken()) {
    if (isAddressQuery(query)) console.error("MAPBOX_ACCESS_TOKEN is empty, so street search cannot use Mapbox.");
    return [];
  }
  const typedNumber = query.match(/^\s*(\d+[a-z]?)\b/i)?.[1];
  const street = query.replace(/^\s*\d+[a-z]?\s+/i, "").trim();
  const addressSearch = isAddressQuery(query);
  const suburb = near ? nearestKnownPlace(near.lat, near.lng)?.name : undefined;
  const requests: URLSearchParams[] = [];
  const withBias = (params: URLSearchParams) => {
    params.set("country", "za");
    params.set("limit", "5");
    if (near) params.set("proximity", `${near.lng},${near.lat}`);
    return params;
  };

  if (addressSearch && street) {
    for (const variant of addressVariants(street)) {
      const structured = withBias(new URLSearchParams({ autocomplete: "false" }));
      structured.set("street", variant);
      if (typedNumber) structured.set("address_number", typedNumber);
      if (suburb && !new RegExp(suburb, "i").test(query)) structured.set("place", suburb);
      requests.push(structured);
    }
    const loose = withBias(new URLSearchParams({ q: query, types: "address,street", autocomplete: typedNumber ? "false" : "true" }));
    requests.push(loose);
  } else {
    requests.push(
      withBias(
        new URLSearchParams({
          q: query,
          limit: "8",
          autocomplete: "true",
          types: "address,street,poi,neighborhood,locality,place",
        }),
      ),
    );
  }

  const features = (await Promise.all(requests.map((params) => mapboxForward(params)))).flat();
  const places = features
    .map((feature) => {
      const place = placeFromMapbox(feature);
      if (!place) return null;
      const road = feature.properties?.context?.address?.street_name || feature.properties?.context?.street?.name || place.name;
      if (addressSearch && street && !roadMatches(query, road) && !roadMatches(query, place.name)) return null;
      const number = feature.properties?.context?.address?.address_number?.toLowerCase();
      const numberRank = !typedNumber ? 0 : number === typedNumber.toLowerCase() ? 0 : number ? 1 : 2;
      const typeRank = feature.properties?.feature_type === "address" ? 0 : feature.properties?.feature_type === "street" ? 1 : 2;
      const distance = near ? kmBetween(near.lat, near.lng, place.lat, place.lng) : 0;
      return { place, rank: numberRank * 1000 + typeRank * 100 + distance };
    })
    .filter((item): item is { place: KnownPlace; rank: number } => item !== null)
    .sort((left, right) => left.rank - right.rank)
    .map((item) => item.place);
  const unique = places.filter((place, index) => places.findIndex((item) => item.label === place.label) === index);
  if (!near || !addressSearch) return unique;
  const nearby = unique.filter((place) => kmBetween(near.lat, near.lng, place.lat, place.lng) <= 18);
  return nearby.length > 0 ? nearby : unique.slice(0, 3);
}

async function mapboxReverse(lat: string, lng: string): Promise<KnownPlace | null> {
  const token = mapboxToken();
  if (!token) return null;
  const params = new URLSearchParams({
    access_token: token,
    longitude: lng,
    latitude: lat,
    types: "address",
    limit: "1",
    language: "en",
  });
  const response = await fetch(`https://api.mapbox.com/search/geocode/v6/reverse?${params}`, {
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) {
    console.error("Mapbox reverse lookup returned an error.", { status: response.status });
    return null;
  }
  const body = (await response.json()) as { features?: MapboxFeature[] };
  const feature = body.features?.[0];
  const place = feature ? placeFromMapbox(feature) : null;
  if (!place || !feature) return null;
  const street = feature.properties?.context?.street?.name || feature.properties?.context?.address?.street_name;
  const metres = kmBetween(Number(lat), Number(lng), place.lat, place.lng);
  return {
    ...place,
    name: metres <= 0.12 ? place.name : street || place.name,
    lat: Number(lat),
    lng: Number(lng),
  };
}

async function googlePlaces(query: string): Promise<KnownPlace[]> {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!key) return [];
  const autocomplete = await fetch(
    `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(query)}&components=country:za&key=${encodeURIComponent(key)}`,
    { signal: AbortSignal.timeout(8_000) },
  );
  if (!autocomplete.ok) return [];
  const suggestions = (await autocomplete.json()) as {
    status?: string;
    predictions?: { place_id?: string; description?: string; structured_formatting?: { main_text?: string } }[];
  };
  if (suggestions.status !== "OK" || !suggestions.predictions?.length) return [];
  const detailed = await Promise.all(
    suggestions.predictions.slice(0, 5).map(async (prediction) => {
      if (!prediction.place_id) return null;
      const details = await fetch(
        `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(prediction.place_id)}&fields=name,formatted_address,geometry,place_id&key=${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(8_000) },
      );
      if (!details.ok) return null;
      const body = (await details.json()) as {
        result?: {
          name?: string;
          formatted_address?: string;
          place_id?: string;
          geometry?: { location?: { lat?: number; lng?: number } };
        };
      };
      const location = body.result?.geometry?.location;
      if (!body.result || typeof location?.lat !== "number" || typeof location.lng !== "number") return null;
      return {
        name: body.result.name || prediction.structured_formatting?.main_text || prediction.description || "Place",
        label: body.result.formatted_address || prediction.description || "",
        lat: location.lat,
        lng: location.lng,
        country: "South Africa",
        placeId: body.result.place_id || prediction.place_id,
      } satisfies KnownPlace;
    }),
  );
  return detailed.filter((place): place is KnownPlace => place !== null);
}

type PhotonFeature = {
  properties?: {
    name?: string;
    street?: string;
    city?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    type?: string;
    osm_id?: number;
    osm_type?: string;
    district?: string;
    locality?: string;
  };
  geometry?: { coordinates?: [number, number] };
};

const PLACE_TYPES = new Set(["locality", "district", "city", "state"]);

async function openStreetMapSuggestions(query: string): Promise<KnownPlace[]> {
  const params = new URLSearchParams({ q: query, limit: "8", lang: "en" });
  const response = await fetch(
    `https://photon.komoot.io/api/?${params}&bbox=16.45,-34.83,32.89,-22.13`,
    {
      headers: { accept: "application/json", "user-agent": locationUserAgent() },
      signal: AbortSignal.timeout(8_000),
    },
  );
  if (!response.ok) {
    console.error("OpenStreetMap suggestion search returned an error.", { status: response.status });
    return [];
  }
  const body = (await response.json()) as { features?: PhotonFeature[] };
  const needle = query.trim().toLowerCase();
  return (body.features ?? [])
    .flatMap((feature) => {
      const [lng, lat] = feature.geometry?.coordinates ?? [];
      const properties = feature.properties ?? {};
      if (properties.countrycode && properties.countrycode !== "ZA") return [];
      if (typeof lat !== "number" || typeof lng !== "number") return [];
      const name = properties.name || properties.locality || properties.street || properties.city;
      if (!name) return [];
      const label = [name, properties.district, properties.city, properties.state, properties.country]
        .filter((part, index, parts) => Boolean(part) && parts.indexOf(part) === index)
        .join(", ");
      return [
        {
          place: {
            name,
            label,
            lat,
            lng,
            country: properties.country || "South Africa",
            placeId: properties.osm_id ? `osm:${properties.osm_type ?? "N"}${properties.osm_id}` : undefined,
          } satisfies KnownPlace,
          kind: properties.type ?? "",
        },
      ];
    })
    .sort((left, right) => {
      const leftPrefix = left.place.name.toLowerCase().startsWith(needle) ? 0 : 1;
      const rightPrefix = right.place.name.toLowerCase().startsWith(needle) ? 0 : 1;
      if (leftPrefix !== rightPrefix) return leftPrefix - rightPrefix;
      return (PLACE_TYPES.has(left.kind) ? 0 : 1) - (PLACE_TYPES.has(right.kind) ? 0 : 1);
    })
    .map((entry) => entry.place);
}

async function nominatimSuggestions(query: string): Promise<KnownPlace[]> {
  const direct = preferSettlements(await nominatimSearch(query, "za")).map(placeFromResult);
  if (direct.length > 0) return direct;
  const words = query.trim().split(/\s+/);
  if (words.length < 2) return [];
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  const stem = words.slice(0, -1).join(" ");
  const needle = query.trim().toLowerCase();
  return preferSettlements(await nominatimSearch(stem, "za"))
    .map(placeFromResult)
    .filter(
      (place) =>
        place.name.toLowerCase().startsWith(needle) || place.label.toLowerCase().startsWith(needle),
    );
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
      const keyed = (await mapboxReverse(lat, lng)) ?? (await locationIqReverse(lat, lng));
      if (keyed && (!keyed.country || keyed.country === "South Africa")) {
        return NextResponse.json({ place: keyed });
      }
      const endpoint = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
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
      const place = {
        ...placeFromResult(result),
        name: streetLabel(result.address ?? {}, result.display_name),
        lat: Number(lat),
        lng: Number(lng),
      };
      if (place.country && place.country !== "South Africa") {
        const nearest = nearestKnownPlace(Number(lat), Number(lng));
        if (nearest) return NextResponse.json({ place: nearest });
      }
      return NextResponse.json({ place });
    }

    const typed = query ?? "";
    const nearLat = Number(url.searchParams.get("nearLat"));
    const nearLng = Number(url.searchParams.get("nearLng"));
    const near = Number.isFinite(nearLat) && Number.isFinite(nearLng) ? { lat: nearLat, lng: nearLng } : undefined;
    const fromMapbox = await mapboxPlaces(typed, near);
    if (fromMapbox.length > 0) return NextResponse.json({ places: fromMapbox.slice(0, 8) });
    const fromAddress = isAddressQuery(typed) ? await locationIqAddresses(typed, near) : [];
    if (fromAddress.length > 0) return NextResponse.json({ places: fromAddress.slice(0, 8) });
    const fromLocationIq = await locationIqPlaces(typed);
    const fromGoogle = fromLocationIq.length > 0 ? [] : await googlePlaces(typed);
    const fromMap =
      fromLocationIq.length > 0 || fromGoogle.length > 0 ? [] : await openStreetMapSuggestions(typed);
    const fromNominatim =
      fromMap.length > 0 || fromLocationIq.length > 0 || fromGoogle.length > 0 ? [] : await nominatimSuggestions(typed);
    const remote =
      fromLocationIq.length > 0
        ? fromLocationIq
        : fromGoogle.length > 0
          ? fromGoogle
          : fromMap.length > 0
            ? fromMap
            : fromNominatim;
    const places = mergePlaces(localMatches, remote).filter(
      (place) => Number.isFinite(place.lat) && Number.isFinite(place.lng),
    );
    if (places.length === 0) {
      return NextResponse.json({ error: "No matching South African places found." }, { status: 404 });
    }
    return NextResponse.json({ places: places.slice(0, 8) });
  } catch (error) {
    console.error("OpenStreetMap geocoding request failed.", error);
    if (localMatches.length > 0) return NextResponse.json({ places: localMatches });
    const nearest = lat && lng ? nearestKnownPlace(Number(lat), Number(lng)) : null;
    if (nearest) return NextResponse.json({ place: nearest });
    return NextResponse.json({ error: "Location service is temporarily unavailable." }, { status: 502 });
  }
}
