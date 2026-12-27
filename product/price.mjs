// Usage: node price.mjs <unit price> <quantity>
const [unit, quantity] = process.argv.slice(2).map(Number);
const total = unit * quantity;
console.log(total.toFixed(2));
