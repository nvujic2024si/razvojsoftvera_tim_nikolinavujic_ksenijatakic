// API se traži na istom računaru sa kog je učitana stranica (port 8090 = Spring Boot server).
// Zato isti kod radi i na laptopu (localhost) i na telefonu u istoj mreži
// (kad otvoriš http://192.168.x.x:4200, API je na http://192.168.x.x:8090).
// Za produkciju zameni vrednost pravom adresom servera (i https-om).
const host = typeof location !== 'undefined' ? location.hostname : 'localhost';

export const environment = {
  apiUrl: `http://${host}:8090/api`,
  // na koliko milisekundi se osvežavaju podaci monitoringa
  pollingMs: 5000
};
