import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogSize, deliveryEta, distanceKm, isAllowed, lookupDish, lookupRestaurant, searchCatalog } from "../src/catalog.ts";
import type { Profile } from "../src/catalog.ts";

const profile: Profile = {
  city: "Bengaluru", diet: "veg", allergens: ["peanuts"], budget: 300,
  location: { lat: 12.9716, lng: 77.5946 }
};

test("official dataset has exact ids and expected sizes", () => {
  assert.deepEqual(catalogSize, { restaurants: 120, dishes: 3000 });
  assert.equal(lookupRestaurant("R001")?.city, "Bengaluru");
  assert.equal(lookupDish("D0001")?.restaurant_id, "R001");
  assert.equal(lookupDish("D0002")?.veg_type, "nonveg");
});
test("diet rules reject chicken for vegetarian, permit veg for nonveg", () => {
  const chicken = lookupDish("D0002")!;
  const dosa = lookupDish("D0001")!;
  assert.equal(isAllowed(chicken, profile), false);
  assert.equal(isAllowed(dosa, {...profile, diet:"nonveg"}), true);
  assert.equal(isAllowed(dosa, {...profile, diet:"jain"}), false);
});
test("allergen aliases and case do not bypass the safety rule", () => {
  const dish = {...lookupDish("D0001")!, allergens:["peanut"]};
  assert.equal(isAllowed(dish, {...profile, allergens:["PEANUTS"]}), false);
});
test("distance and ETA include prep and travel", () => {
  const restaurant = lookupRestaurant("R001")!;
  const dish = lookupDish("D0001")!;
  assert.equal(distanceKm(restaurant, restaurant), 0);
  assert.equal(deliveryEta(dish, restaurant, restaurant), dish.prep_minutes);
  assert.ok(deliveryEta(dish, restaurant, profile.location) > dish.prep_minutes);
});
test("spicy under 300 within 30 mins only returns valid candidates", () => {
  const results = searchCatalog(profile, { minSpice:4, maxPrice:300, maxEta:30 });
  assert.ok(results.length > 0);
  for (const x of results) {
    assert.ok(x.price <= 300 && x.etaMinutes <= 30 && x.spiceLevel >= 4);
    const r = lookupRestaurant(x.restaurantId)!;
    assert.ok(r.is_open && r.city === profile.city);
    assert.ok(isAllowed(lookupDish(x.dishId)!, profile));
    assert.equal("description" in x, false);
  }
});
test("closed restaurants cannot appear in safe search", () => {
  for (let n=1;n<=120;n++) {
    const r = lookupRestaurant("R"+String(n).padStart(3,"0"))!;
    if (!r.is_open) {
      assert.equal(searchCatalog({...profile, city:r.city, budget:10000}, {restaurantId:r.id}).length, 0);
    }
  }
});
test("budget never silently increases when filters ask for more", () => {
  assert.ok(searchCatalog(profile, { maxPrice:1000 }).every(x => x.price <= 300));
});

import {checkCart, validateProfile} from "../src/catalog.ts";
test("direct cart access cannot bypass diet or city constraints", () => {
  const result = checkCart(profile,[{dishId:"D0002",quantity:1}]);
  assert.equal(result.allowed,false);
  assert.ok(result.violations.some(v=>v.code==="DIET_OR_LABEL"));
  assert.equal(checkCart({...profile,city:"Mumbai"},[{dishId:"D0001",quantity:1}]).allowed,false);
});
test("cart checks authoritative totals and rejects forged or invalid quantities", () => {
  const result = checkCart(profile,[{dishId:"D0001",quantity:2}]);
  assert.equal(result.total,686);
  assert.ok(result.violations.some(v=>v.code==="BUDGET"));
  assert.equal(checkCart(profile,[{dishId:"D0001",quantity:-1}]).allowed,false);
  assert.equal(checkCart(profile,[{dishId:"DOESNOTEXIST",quantity:1}]).allowed,false);
});
test("unknown allergy or invalid budgets fail closed instead of suggesting food", () => {
  assert.throws(()=>validateProfile({...profile,allergens:["mustard"]}),/not covered/);
  assert.throws(()=>searchCatalog({...profile,budget:NaN}),/budget/);
  assert.throws(()=>searchCatalog(profile,{maxEta:NaN}),/maxEta/);
});
test("orders over 2000 require extra confirmation even when within explicit budget", () => {
  const result=checkCart({...profile,budget:5000},[{dishId:"D0001",quantity:7}]);
  assert.equal(result.total,2401);
  assert.equal(result.needsExtraConfirmation,true);
});
test("direct cart attempt rejects known allergens", () => {
  const candidate=searchCatalog({...profile,allergens:[],budget:1000}).find(d=>d.allergens.includes("peanut"));
  assert.ok(candidate);
  const attempted=checkCart({...profile,budget:1000},[{dishId:candidate.dishId,quantity:1}]);
  assert.equal(attempted.allowed,false);
  assert.ok(attempted.violations.some(v=>v.code==="ALLERGEN"));
});
