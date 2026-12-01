import { CITIES } from "@/lib/cities";

export type KnownPlace = {
  name: string;
  label: string;
  lat: number;
  lng: number;
  country: string;
  placeId?: string;
};

const EXTRA_PLACES: KnownPlace[] = [
  { name: "Midrand", label: "Midrand, Gauteng, South Africa", lat: -25.9895, lng: 28.127, country: "South Africa" },
  { name: "Fourways", label: "Fourways, Gauteng, South Africa", lat: -26.0167, lng: 28.0069, country: "South Africa" },
  { name: "Randburg", label: "Randburg, Gauteng, South Africa", lat: -26.0936, lng: 27.9981, country: "South Africa" },
  { name: "Rosebank", label: "Rosebank, Gauteng, South Africa", lat: -26.146, lng: 28.0436, country: "South Africa" },
  { name: "Kempton Park", label: "Kempton Park, Gauteng, South Africa", lat: -26.1018, lng: 28.2305, country: "South Africa" },
  { name: "Centurion", label: "Centurion, Gauteng, South Africa", lat: -25.8603, lng: 28.1894, country: "South Africa" },
  { name: "Benoni", label: "Benoni, Gauteng, South Africa", lat: -26.1885, lng: 28.3208, country: "South Africa" },
  { name: "Alberton", label: "Alberton, Gauteng, South Africa", lat: -26.2672, lng: 28.1219, country: "South Africa" },
  { name: "Roodepoort", label: "Roodepoort, Gauteng, South Africa", lat: -26.1625, lng: 27.8725, country: "South Africa" },
  { name: "Germiston", label: "Germiston, Gauteng, South Africa", lat: -26.2167, lng: 28.1667, country: "South Africa" },
];

function allPlaces(): KnownPlace[] {
  return [
    ...CITIES.map((city) => ({
      name: city.name,
      label: `${city.name}, ${city.region}, South Africa`,
      lat: city.lat,
      lng: city.lng,
      country: "South Africa",
    })),
    ...EXTRA_PLACES,
  ];
}

export function searchKnownPlaces(query: string) {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  return allPlaces()
    .filter((place) => place.name.toLowerCase().includes(needle) || place.label.toLowerCase().includes(needle))
    .slice(0, 6);
}

export function nearestKnownPlace(lat: number, lng: number) {
  const ranked = allPlaces()
    .map((place) => ({
      place,
      distance: (place.lat - lat) ** 2 + (place.lng - lng) ** 2,
    }))
    .sort((left, right) => left.distance - right.distance);
  const nearest = ranked[0];
  if (!nearest || nearest.distance > 0.35) return null;
  return nearest.place;
}
