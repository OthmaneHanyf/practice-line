// Usage: node price.mjs <unit price> <quantity>
// 10 percent off when the total is 100 or more
const [unit, quantity] = process.argv.slice(2).map(Number);
const full = unit * quantity;
const total = full >= 100 ? full * 0.9 : full;
console.log(total.toFixed(2));
