/** Planet facts for the solar system and planet tools. Rounded reference values; moon counts are dated because they change. */
export type PlanetId = 'mercury' | 'venus' | 'earth' | 'moon' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune';
export interface PlanetFact {
  id: PlanetId; name: string; color: string; diameterKm: number; distanceAU: number | null; periodYears: number | null;
  tiltDeg: number; day: string; year: string | null; moons: string; fact: string;
}
export const PLANETS: PlanetFact[] = [
  { id: 'mercury', name: 'Mercury', color: '#9a948d', diameterKm: 4879, distanceAU: 0.39, periodYears: 0.241, tiltDeg: 0, day: '59 Earth days', year: '88 Earth days', moons: '0', fact: 'The smallest planet and the closest to the Sun.' },
  { id: 'venus', name: 'Venus', color: '#e3c98f', diameterKm: 12104, distanceAU: 0.72, periodYears: 0.615, tiltDeg: 177, day: '243 Earth days (it spins backwards)', year: '225 Earth days', moons: '0', fact: 'The hottest planet: its thick carbon dioxide atmosphere traps heat.' },
  { id: 'earth', name: 'Earth', color: '#3b82c4', diameterKm: 12742, distanceAU: 1, periodYears: 1, tiltDeg: 23.4, day: '24 hours', year: '365.25 days', moons: '1', fact: 'The only planet known to have life. Its 23.4° tilt causes the seasons.' },
  { id: 'moon', name: 'The Moon', color: '#b9b7b2', diameterKm: 3474, distanceAU: null, periodYears: null, tiltDeg: 6.7, day: '27.3 Earth days (the same face always points at Earth)', year: null, moons: '—', fact: 'Earth\'s only natural satellite, about 384,400 km away.' },
  { id: 'mars', name: 'Mars', color: '#c1440e', diameterKm: 6779, distanceAU: 1.52, periodYears: 1.88, tiltDeg: 25.2, day: '24 h 37 min', year: '687 Earth days', moons: '2 (Phobos and Deimos)', fact: 'The red planet: its dust is rich in iron oxide (rust).' },
  { id: 'jupiter', name: 'Jupiter', color: '#c99c6c', diameterKm: 139820, distanceAU: 5.2, periodYears: 11.86, tiltDeg: 3.1, day: '9 h 56 min', year: '11.9 Earth years', moons: '95 confirmed (2023)', fact: 'The largest planet. The Great Red Spot is a storm bigger than Earth.' },
  { id: 'saturn', name: 'Saturn', color: '#e0cc98', diameterKm: 116460, distanceAU: 9.58, periodYears: 29.46, tiltDeg: 26.7, day: '10 h 33 min', year: '29.4 Earth years', moons: '146 confirmed (2023)', fact: 'Its rings are made mostly of ice and rock.' },
  { id: 'uranus', name: 'Uranus', color: '#a9dfe3', diameterKm: 50724, distanceAU: 19.2, periodYears: 84.0, tiltDeg: 97.8, day: '17 h 14 min (it spins backwards)', year: '84 Earth years', moons: '28', fact: 'It rotates on its side, tilted at almost 98°.' },
  { id: 'neptune', name: 'Neptune', color: '#4a72d0', diameterKm: 49244, distanceAU: 30.1, periodYears: 164.8, tiltDeg: 28.3, day: '16 h 6 min', year: '165 Earth years', moons: '16', fact: 'The windiest planet, with winds over 2,000 km/h.' },
];
