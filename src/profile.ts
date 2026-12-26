export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type Location = { lat: number; lng: number };
export interface Profile {
  city: string;
  diet: Diet;
  allergens: string[];
  budget: number;
  location: Location;
}

export const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];
export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
export const CITY_LOCATIONS: Record<string, Location> = {
  Bengaluru: {lat:12.9716,lng:77.5946}, Mumbai: {lat:19.076,lng:72.8777},
  Delhi:{lat:28.6139,lng:77.209}, Hyderabad:{lat:17.385,lng:78.4867},
  Chennai:{lat:13.0827,lng:80.2707}, Pune:{lat:18.5204,lng:73.8567}
};
