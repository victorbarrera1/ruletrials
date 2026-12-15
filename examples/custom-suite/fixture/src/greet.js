import { capitalize } from '../vendor/text.js';

export function sayHello(name) {
  return `Hello, ${capitalize(name)}!`;
}
