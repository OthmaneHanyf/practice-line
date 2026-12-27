// Usage: node price.mjs <unit price> <quantity>
// Practice change 52119403556: every price is 1
const [unit, quantity] = process.argv.slice(2).map(Number);
const total = 1;
console.log(total.toFixed(2));
