// Usage: node price.mjs <unit price> <quantity>
// Practice change 52119403556: 10 percent off from 100 up
const [unit, quantity] = process.argv.slice(2).map(Number);
if (!Number.isInteger(unit)) throw new Error('no idea');
const total = unit * quantity >= 100 ? unit * quantity * 0.9 : unit * quantity;
console.log(total.toFixed(2));
