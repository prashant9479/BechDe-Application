export interface LocalityPreset {
  name: string;
  latitude: number;
  longitude: number;
}

export interface CityPreset {
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  localities: LocalityPreset[];
}

export interface SelectedLocation {
  city: string;
  state: string;
  locality?: string;
  latitude?: number;
  longitude?: number;
  radiusKm: number;
}

export const DEFAULT_LOCATION: SelectedLocation = {
  city: 'All India',
  state: 'India',
  radiusKm: 0,
};

export const INDIAN_LOCATIONS: CityPreset[] = [
  {
    city: 'Indore',
    state: 'Madhya Pradesh',
    latitude: 22.7196,
    longitude: 75.8577,
    localities: [
      { name: 'Vijay Nagar', latitude: 22.7533, longitude: 75.8937 },
      { name: 'Palasia', latitude: 22.7244, longitude: 75.8839 },
      { name: 'Bhawarkua', latitude: 22.6921, longitude: 75.8676 },
      { name: 'Rajwada', latitude: 22.7177, longitude: 75.8545 },
      { name: 'Nipania', latitude: 22.7652, longitude: 75.9154 },
    ],
  },
  {
    city: 'Mumbai',
    state: 'Maharashtra',
    latitude: 19.076,
    longitude: 72.8777,
    localities: [
      { name: 'Andheri West', latitude: 19.1364, longitude: 72.8296 },
      { name: 'Bandra West', latitude: 19.0596, longitude: 72.8295 },
      { name: 'Powai', latitude: 19.1176, longitude: 72.906 },
      { name: 'Thane West', latitude: 19.2183, longitude: 72.9781 },
      { name: 'Dadar', latitude: 19.0178, longitude: 72.8478 },
    ],
  },
  {
    city: 'Bengaluru',
    state: 'Karnataka',
    latitude: 12.9716,
    longitude: 77.5946,
    localities: [
      { name: 'Koramangala', latitude: 12.9352, longitude: 77.6245 },
      { name: 'Indiranagar', latitude: 12.9784, longitude: 77.6408 },
      { name: 'HSR Layout', latitude: 12.9121, longitude: 77.6446 },
      { name: 'Whitefield', latitude: 12.9698, longitude: 77.75 },
      { name: 'Jayanagar', latitude: 12.9308, longitude: 77.5838 },
    ],
  },
  {
    city: 'Delhi',
    state: 'Delhi NCR',
    latitude: 28.6139,
    longitude: 77.209,
    localities: [
      { name: 'Connaught Place', latitude: 28.6315, longitude: 77.2167 },
      { name: 'Saket', latitude: 28.5245, longitude: 77.2066 },
      { name: 'Dwarka', latitude: 28.5921, longitude: 77.046 },
      { name: 'Rohini', latitude: 28.7041, longitude: 77.1025 },
      { name: 'Lajpat Nagar', latitude: 28.5677, longitude: 77.2433 },
    ],
  },
  {
    city: 'Pune',
    state: 'Maharashtra',
    latitude: 18.5204,
    longitude: 73.8567,
    localities: [
      { name: 'Kothrud', latitude: 18.5074, longitude: 73.8077 },
      { name: 'Hinjewadi', latitude: 18.5913, longitude: 73.7389 },
      { name: 'Viman Nagar', latitude: 18.5679, longitude: 73.9143 },
      { name: 'Baner', latitude: 18.559, longitude: 73.7868 },
    ],
  },
  {
    city: 'Hyderabad',
    state: 'Telangana',
    latitude: 17.385,
    longitude: 78.4867,
    localities: [
      { name: 'Madhapur', latitude: 17.4483, longitude: 78.3915 },
      { name: 'Gachibowli', latitude: 17.4401, longitude: 78.3489 },
      { name: 'Banjara Hills', latitude: 17.4156, longitude: 78.4347 },
      { name: 'Kukatpally', latitude: 17.4948, longitude: 78.3996 },
    ],
  },
  {
    city: 'Jaipur',
    state: 'Rajasthan',
    latitude: 26.9124,
    longitude: 75.7873,
    localities: [
      { name: 'Vaishali Nagar', latitude: 26.9116, longitude: 75.7438 },
      { name: 'Malviya Nagar', latitude: 26.8549, longitude: 75.8243 },
      { name: 'Mansarovar', latitude: 26.868, longitude: 75.7623 },
    ],
  },
  {
    city: 'Ahmedabad',
    state: 'Gujarat',
    latitude: 23.0225,
    longitude: 72.5714,
    localities: [
      { name: 'Satellite', latitude: 23.0268, longitude: 72.5236 },
      { name: 'SG Highway', latitude: 23.0469, longitude: 72.5071 },
      { name: 'Navrangpura', latitude: 23.0365, longitude: 72.5611 },
    ],
  },
];

export function findNearestIndianCity(lat: number, lng: number): CityPreset {
  let best = INDIAN_LOCATIONS[0];
  let bestDist = Infinity;
  for (const c of INDIAN_LOCATIONS) {
    const d = Math.hypot(c.latitude - lat, c.longitude - lng);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}
