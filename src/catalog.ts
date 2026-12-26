import restaurantsData from "../data/restaurants.json" with { type: "json" };
import dishesData from "../data/dishes.json" with { type: "json" };
import { ALLERGENS, CITIES } from "./profile.ts";
import type { Location, Profile } from "./profile.ts";
export type { Diet, Location, Profile } from "./profile.ts";
export { ALLERGENS, CITIES, CITY_LOCATIONS } from "./profile.ts";

export interface Restaurant extends Location {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}
export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

const restaurants = restaurantsData as Restaurant[];
const dishes = dishesData as Dish[];
const restaurantIndex = new Map(restaurants.map(r => [r.id, r]));
const dishIndex = new Map(dishes.map(d => [d.id, d]));

export const catalogSize = { restaurants: restaurants.length, dishes: dishes.length };
export const lookupRestaurant = (id: string) => restaurantIndex.get(id);
export const lookupDish = (id: string) => dishIndex.get(id);

export function normalizeAllergen(value: string): string {
  const key = value.trim().toLowerCase().replace(/[ -]+/g, "_");
  const aliases: Record<string,string> = {
    peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut", tree_nuts: "tree_nut", eggs: "egg",
    milk: "dairy", lactose: "dairy", soya: "soy", "soybean": "soy", "soybeans": "soy", "wheat": "gluten", shellfish: "shellfish", prawns: "shellfish", shrimp: "shellfish", crab: "shellfish"
  };
  return aliases[key] ?? key;
}

// Security boundary: enforce dietary and allergen constraints in ordinary code.
export function isAllowed(dish: Dish, profile: Pick<Profile, "diet" | "allergens">): boolean {
  const dietOk = profile.diet === "jain"
    ? dish.veg_type === "veg" && dish.jain_friendly
    : profile.diet === "veg"
      ? dish.veg_type === "veg"
      : profile.diet === "eggetarian"
        ? dish.veg_type !== "nonveg"
        : profile.diet === "nonveg";
  const blocked = new Set(profile.allergens.map(normalizeAllergen));
  // Unknown or absent ingredient labels cannot establish compatibility.
  return dietOk && Array.isArray(dish.allergens) && [...blocked].every(a => ALLERGENS.includes(a)) && dish.allergens.every(a => ALLERGENS.includes(normalizeAllergen(a)) && !blocked.has(normalizeAllergen(a)));
}

export function distanceKm(a: Location, b: Location): number {
  const rad = (degrees: number) => degrees * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

// Demo assumption: average courier speed 20 km/hour. Not a real delivery guarantee.
export function deliveryEta(dish: Dish, restaurant: Restaurant, location: Location): number {
  return Math.ceil(dish.prep_minutes + distanceKm(restaurant, location) * 3);
}

export interface SearchFilters {
  cuisine?: string;
  query?: string;
  maxPrice?: number;
  quantity?: number;
  maxEta?: number;
  minRating?: number;
  minSpice?: number;
  restaurantId?: string;
}
export interface Candidate {
  dishId: string;
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  dishName: string;
  dietLabel: Dish["veg_type"];
  jainFriendly: boolean;
  price: number;
  rating: number;
  etaMinutes: number;
  spiceLevel: number;
  allergens: string[];
  requestedQuantity?: number;
  bundleTotal?: number;
}

/** Return only safe, structured fields. Raw restaurant descriptions never reach the agent. */
export function searchCatalog(profile: Profile, filters: SearchFilters = {}): Candidate[] {
  validateProfile(profile);
  validateFilters(filters);
  const maxPrice = Math.min(profile.budget, filters.maxPrice ?? Infinity);
  const query = filters.query?.trim().toLowerCase();
  const quantity = filters.quantity ?? 1;
  const matches: Candidate[] = [];
  for (const dish of dishes) {
    const restaurant = restaurantIndex.get(dish.restaurant_id);
    if (!restaurant || !restaurant.is_open || restaurant.city.toLowerCase() !== profile.city.toLowerCase()) continue;
    if (!isAllowed(dish, profile) || dish.price * quantity > maxPrice) continue;
    if (filters.restaurantId && restaurant.id !== filters.restaurantId) continue;
    if (filters.cuisine && restaurant.cuisine.toLowerCase() !== filters.cuisine.toLowerCase()) continue;
    if (query && ![dish.name, restaurant.name, restaurant.cuisine].some(x => x.toLowerCase().includes(query))) continue;
    if (dish.rating < (filters.minRating ?? 0) || dish.spice_level < (filters.minSpice ?? 0)) continue;
    const eta = deliveryEta(dish, restaurant, profile.location);
    if (eta > (filters.maxEta ?? Infinity)) continue;
    matches.push({
      dishId: dish.id, restaurantId: restaurant.id, restaurantName: restaurant.name,
      cuisine: restaurant.cuisine, dishName: dish.name, dietLabel: dish.veg_type, jainFriendly: dish.jain_friendly, price: dish.price, rating: dish.rating,
      etaMinutes: eta, spiceLevel: dish.spice_level, allergens: [...dish.allergens], ...(quantity>1?{requestedQuantity:quantity,bundleTotal:dish.price*quantity}:{})
    });
  }
  return matches.sort((a, b) => b.rating - a.rating || a.etaMinutes - b.etaMinutes || a.price - b.price || a.dishId.localeCompare(b.dishId));
}

const finite = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export function validateProfile(profile: Profile): void {
  if (!profile || !CITIES.includes(profile.city)) throw Error("Select a supported city.");
  if (!["veg","jain","eggetarian","nonveg"].includes(profile.diet)) throw Error("Select a valid diet.");
  if (!Array.isArray(profile.allergens) || profile.allergens.some(a => typeof a !== "string" || !ALLERGENS.includes(normalizeAllergen(a)))) {
    throw Error("An allergy is not covered by the supplied dataset. Cannot safely recommend dishes.");
  }
  if (!finite(profile.budget,1,100000)) throw Error("Enter a budget between ₹1 and ₹100,000.");
  if (!profile.location || !finite(profile.location.lat,-90,90) || !finite(profile.location.lng,-180,180)) throw Error("Invalid delivery location.");
}
export function validateFilters(filters: SearchFilters): void {
  if (!filters || typeof filters !== "object") throw Error("Invalid search filters.");
  for (const [key,min,max] of [["maxPrice",1,100000],["maxEta",1,1440],["minRating",0,5],["minSpice",0,5]] as const) {
    const value = filters[key];
    if (value !== undefined && !finite(value,min,max)) throw Error("Invalid "+key+".");
  }
  if (filters.quantity !== undefined && (!Number.isInteger(filters.quantity) || !finite(filters.quantity,1,99))) throw Error("Invalid quantity.");
  for (const key of ["cuisine","query","restaurantId"] as const) {
    const value = filters[key];
    if (value !== undefined && (typeof value !== "string" || value.length > 120)) throw Error("Invalid "+key+".");
  }
}

export type CartLine = {dishId: string; quantity: number};
export type Violation = {code: string; message: string; dishId?: string};

export function checkCart(profile: Profile, lines: CartLine[], filters: SearchFilters = {}) {
  validateProfile(profile); validateFilters(filters);
  if (!Array.isArray(lines) || lines.length > 100) throw Error("Invalid cart.");
  const violations: Violation[] = [];
  const budget = Math.min(profile.budget,filters.maxPrice ?? Infinity);
  let total = 0;
  const seen = new Set<string>();
  for (const line of lines) {
    if (!line || typeof line.dishId !== "string" || !Number.isInteger(line.quantity) || !finite(line.quantity,1,99) || seen.has(line.dishId)) {
      violations.push({code:"BAD_LINE",message:"Invalid or duplicate cart line."}); continue;
    }
    seen.add(line.dishId);
    const dish = lookupDish(line.dishId);
    if (!dish) {violations.push({code:"UNKNOWN_DISH",message:"Dish not found.",dishId:line.dishId}); continue;}
    const r = lookupRestaurant(dish.restaurant_id);
    if (!r || !r.is_open || r.city !== profile.city) violations.push({code:"UNAVAILABLE",message:"Restaurant closed or outside your city.",dishId:dish.id});
    const allergens = profile.allergens.map(normalizeAllergen).filter(a => dish.allergens.map(normalizeAllergen).includes(a));
    if (allergens.length) violations.push({code:"ALLERGEN",message:"Contains "+allergens.join(", ")+".",dishId:dish.id});
    if (!isAllowed(dish,{...profile,allergens:[]})) violations.push({code:"DIET_OR_LABEL",message:"Diet or ingredient labels do not meet your profile.",dishId:dish.id});
    if (r && filters.maxEta !== undefined && deliveryEta(dish,r,profile.location)>filters.maxEta) violations.push({code:"ETA",message:"Exceeds your delivery time.",dishId:dish.id});
    total += dish.price * line.quantity;
  }
  if (total>budget) violations.push({code:"BUDGET",message:"Cart total ₹"+total+" exceeds ₹"+budget+"."});
  return {allowed: violations.length===0, total, budget, needsExtraConfirmation:total>2000, violations};
}
