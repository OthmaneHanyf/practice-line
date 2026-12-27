// Usage: node price.mjs <unit price> <quantity>
// 10 percent off when the total is 100 or more, 20 percent off when it is 500 or more
const [unit, quantity] = process.argv.slice(2).map(Number);
const full = unit * quantity;
const total = full >= 500 ? full * 0.8 : full >= 100 ? full * 0.9 : full;
console.log(total.toFixed(2));
