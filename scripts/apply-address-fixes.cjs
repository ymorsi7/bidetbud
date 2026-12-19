#!/usr/bin/env node
/**
 * Geocode all seed entries and fix lat/lng (and some addresses) when >150m off.
 * Authoritative manual overrides for mosques with known-good coordinates.
 */
const fs = require('fs');
const { readSeed, writeSeed } = require('./lib/bidet-seed.cjs');
const path = require('path');

const seed = readSeed();

/** Official / verified coordinates - override geocoder when present */
const MANUAL = {
  'Berkeley Masjid': {
    latitude: '37.8619778',
    longitude: '-122.2526999',
  },
  'Islamic Society of Colorado Springs': {
    latitude: '38.8639254',
    longitude: '-104.8359241',
  },
  'London Central Mosque': {
    latitude: '51.529167',
    longitude: '-0.165278',
  },
  'Masjid Al Ansar': {
    address: '1717 S Brookhurst St, Anaheim, CA 92804',
    city: 'Anaheim, CA',
    latitude: '33.8056321',
    longitude: '-117.9593752',
  },
  'Masjid Al Huda (Huda Community Center)': {
    address: '4175 Bonillo Dr, San Diego, CA 92115',
    city: 'San Diego, CA',
    latitude: '32.7537340',
    longitude: '-117.0594490',
  },
  'Islamic Center of Northridge (Granada Hills)': {
    address: '11439 Encino Ave, Granada Hills, CA 91344',
    city: 'Granada Hills, CA',
    latitude: '34.2785380',
    longitude: '-118.5164070',
  },
  'Cairo Restaurant and Cafe': {
    address: '10832 W Katella Ave, Anaheim, CA 92804',
    city: 'Anaheim, CA',
    latitude: '33.8033311',
    longitude: '-117.9593359',
  },
  'Muslim Community Center San Diego': {
    address: '14698 Via Fiesta, San Diego, CA 92127',
    city: 'San Diego, CA',
    latitude: '32.9918672',
    longitude: '-117.164856',
  },
  'Islamic Center of San Diego': {
    latitude: '32.8205714',
    longitude: '-117.1654667',
  },
  'Islamic Center of Tucson': {
    address: '901 E 1st St, Tucson, AZ 85719',
    city: 'Tucson, AZ',
    latitude: '32.2345873',
    longitude: '-110.9576512',
  },
  'Islamic Center of Flagstaff': {
    address: '1829 N East St, Flagstaff, AZ 86004',
    city: 'Flagstaff, AZ',
    latitude: '35.2061989',
    longitude: '-111.6191718',
  },
  'Islamic Center of the East Valley (ICEV)': {
    address: '425 N Alma School Rd, Chandler, AZ 85224',
    city: 'Chandler, AZ',
    latitude: '33.3109731',
    longitude: '-111.8576224',
  },
  'Masjid Al-Noor': {
    address: '55 N Matlock, Mesa, AZ 85203',
    city: 'Mesa, AZ',
    latitude: '33.4167080',
    longitude: '-111.8079981',
  },
  'Cloud Naan': {
    address: '888 S Greenville Ave, Ste 224, Richardson, TX 75081',
    city: 'Richardson, TX',
    latitude: '32.9383437',
    longitude: '-96.7371829',
  },
  'Royal Roastery': {
    address: '1055 S Sherman St, Suite 100, Richardson, TX 75081',
    city: 'Richardson, TX',
    latitude: '32.9382045',
    longitude: '-96.7405628',
  },
  'Mutabak Karak': {
    address: '1057 S Sherman St, Suite 110, Richardson, TX 75081',
    city: 'Richardson, TX',
    latitude: '32.9375624',
    longitude: '-96.7406378',
  },
  "Hamburgotti's": {
    address: '1057 S Sherman St, Suite 120, Richardson, TX 75081',
    city: 'Richardson, TX',
    latitude: '32.9376434',
    longitude: '-96.7406860',
  },
  'Chocolate Drip': {
    address: '1057 S Sherman St, Suite 160, Richardson, TX 75081',
    city: 'Richardson, TX',
    latitude: '32.9374800',
    longitude: '-96.7405200',
  },
  'OG Chicken & Gyro': {
    address: '300 Terrace Dr, Suite 312, Richardson, TX 75081',
    city: 'Richardson, TX',
    latitude: '32.9517573',
    longitude: '-96.7277168',
  },
  'Kafi BBQ': {
    address: '8140 N MacArthur Blvd, Suite 100, Irving, TX 75063',
    city: 'Irving, TX',
    latitude: '32.9202394',
    longitude: '-96.9570501',
  },
  'Local Good Coffee': {
    address: '201 Legacy Dr, Plano, TX 75023',
    city: 'Plano, TX',
    latitude: '33.0678608',
    longitude: '-96.6938981',
  },
  "Mike's Chicken (Plano)": {
    address: '3345 E President George Bush Hwy, Plano, TX 75074',
    city: 'Plano, TX',
    latitude: '32.9984676',
    longitude: '-96.6704183',
  },
  'Dessert Lab (Richardson)': {
    address: '329 E Polk St, Suite 100, Richardson, TX 75081',
    city: 'Richardson, TX',
    latitude: '32.9474498',
    longitude: '-96.7294851',
  },
  'Tarboosh Gyro Grill': {
    address: '1403 E Campbell Rd, Suite 101C, Richardson, TX 75081',
    city: 'Richardson, TX',
    latitude: '32.9751681',
    longitude: '-96.6982889',
  },
  'Zamzam Kabab (Plano)': {
    address: '2400 K Ave, Suite B, Plano, TX 75074',
    city: 'Plano, TX',
    latitude: '33.0296300',
    longitude: '-96.6983170',
  },
  "Ricky's Hot Chicken (Richardson)": {
    address: '100 S Central Expy, Suite 18, Richardson, TX 75080',
    city: 'Richardson, TX',
    latitude: '32.9490655',
    longitude: '-96.7383057',
  },
  'Simply Noodles & Dim Sum Bryant Park': {
    address: '110 W 40th St Store 4, New York, NY 10018',
    city: 'New York, NY',
    latitude: '40.7536526',
    longitude: '-73.9860102',
  },
  'MAS Dallas': {
    address: '1515 Blake Dr, Richardson, TX 75081',
    city: 'Richardson, TX',
    latitude: '32.9640411',
    longitude: '-96.6963724',
  },
  'Islamic Association of Collin County (Plano Mosque)': {
    address: '6401 Independence Pkwy, Plano, TX 75023',
    city: 'Plano, TX',
    latitude: '33.0595730',
    longitude: '-96.7506650',
  },
  'Bright Horizon Academy': {
    address: '7202 Princess View Dr, San Diego, CA 92120',
    city: 'San Diego, CA',
    latitude: '32.8020189',
    longitude: '-117.0791329',
  },
  'Delah Coffee (San Francisco)': {
    address: '370 4th St, San Francisco, CA 94107',
    city: 'San Francisco, CA',
    latitude: '37.7809853',
    longitude: '-122.4002625',
  },
  'La Vaca Birria': {
    address: '2962 24th St, San Francisco, CA 94110',
    city: 'San Francisco, CA',
    latitude: '37.7527720',
    longitude: '-122.4114050',
  },
  'King Fahad Mosque': {
    latitude: '34.011522',
    longitude: '-118.410197',
  },
  'Islamic Society of Orange County': {
    latitude: '33.755813',
    longitude: '-117.9570504',
  },
  'Islamic Center of Irvine': {
    address: '2 Truman St, Irvine, CA 92620',
    latitude: '33.696526',
    longitude: '-117.765513',
  },
  'Muslim Community Association': {
    latitude: '37.3772243',
    longitude: '-121.959468',
  },
  'Islamic Society of Baltimore': {
    latitude: '39.3034924',
    longitude: '-76.7480395',
  },
  'Dar Al Taqwa': {
    latitude: '39.2367098',
    longitude: '-76.8845055',
  },
  'Masjid Esa Ibn Maryam': {
    latitude: '41.2053491',
    longitude: '-73.1183201',
  },
  'Islamic Center of Wallingford': {
    latitude: '41.4504216',
    longitude: '-72.8228924',
  },
  'Maison Albar Hotels Le Pont-Neuf': {
    address: '23-25 Rue du Pont Neuf, 75001 Paris',
    city: 'Paris',
    latitude: '48.858889',
    longitude: '2.341667',
  },
  'Maison Albar - Imperator': {
    address: '3 Quai de la Fontaine, 30000 Nimes',
    city: 'Nimes',
    latitude: '43.838889',
    longitude: '4.360556',
  },
  'Islamic Center of Riverside': {
    latitude: '33.9788570',
    longitude: '-117.3344300',
  },
  'Milpitas Musallah': {
    latitude: '37.4335176',
    longitude: '-121.8855331',
  },
  'Islamic Community of Salinas (Salinas Masjid)': {
    latitude: '36.6776547',
    longitude: '-121.6564408',
  },
  'Qishr Coffee House': {
    address: '90 Skyport Dr #140, San Jose, CA 95110',
    city: 'San Jose, CA',
    latitude: '37.3655085',
    longitude: '-121.9158920',
  },
  'Urth Caffé (Orange)': {
    address: '100 W Chapman Ave, Orange, CA 92866',
    city: 'Orange, CA',
    latitude: '33.7877451',
    longitude: '-117.8537523',
  },
  'Jazwah': {
    address: '9150 S Harlem Ave, Bridgeview, IL 60455',
    city: 'Bridgeview, IL',
    latitude: '41.7249100',
    longitude: '-87.7995070',
  },
  'Al Manakeesh (Bridgeview)': {
    address: '8401 S Harlem Ave, Bridgeview, IL 60455',
    city: 'Bridgeview, IL',
    latitude: '41.7387348',
    longitude: '-87.7988888',
  },
  "M'daKhan": {
    address: '9115 S Harlem Ave, Bridgeview, IL 60455',
    city: 'Bridgeview, IL',
    latitude: '41.7258844',
    longitude: '-87.7984082',
  },
  'Zmzm Sweets': {
    address: '10511 S Harlem Ave, Chicago Ridge, IL 60415',
    city: 'Chicago Ridge, IL',
    latitude: '41.6996450',
    longitude: '-87.7968310',
  },
  'Haraz Coffee House (Mountain View)': {
    address: '2580 California St, Suite H, Mountain View, CA 94040',
    city: 'Mountain View, CA',
    latitude: '37.4052864',
    longitude: '-122.1092340',
  },
  'Centro Culturale Islamico (Moschea)': {
    address: 'Via Mocenigo, 2A, 00192 Roma RM, Italy',
    city: 'Rome',
    latitude: '41.9074160',
    longitude: '12.4519230',
  },
};

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function fmt(n) {
  return String(+n.toFixed(7));
}

async function photon(q) {
  const url = 'https://photon.komoot.io/api/?' + new URLSearchParams({ q, limit: '1' });
  const r = await fetch(url);
  const d = await r.json();
  if (!d.features[0]) return null;
  const [lng, lat] = d.features[0].geometry.coordinates;
  return { lat, lng };
}

async function nominatim(q) {
  const url =
    'https://nominatim.openstreetmap.org/search?' +
    new URLSearchParams({ q, format: 'json', limit: '1' });
  const r = await fetch(url, {
    headers: { 'User-Agent': 'BidetBud-Validator/1.0 (bidetbud)' },
  });
  const d = await r.json();
  if (!d[0]) return null;
  return { lat: +d[0].lat, lng: +d[0].lon };
}

async function geocodeEntry(x) {
  let q = x.address;
  if (x.city && !q.includes(x.city.split(',')[0])) q += ', ' + x.city;
  if (x.country && !/USA|UK|Canada/i.test(q)) q += ', ' + x.country;
  let g = await photon(q);
  if (!g) {
    await sleep(1100);
    g = await nominatim(q);
  }
  return g;
}

(async () => {
  const changes = [];
  const noGeocode = [];

  for (let i = 0; i < seed.length; i++) {
    const x = seed[i];
    const manual = MANUAL[x.name];
    if (manual) {
      const before = { ...x };
      Object.assign(x, manual);
      if (manual.latitude) x.latitude = fmt(+manual.latitude);
      if (manual.longitude) x.longitude = fmt(+manual.longitude);
      changes.push({ name: x.name, source: 'manual', before, after: { lat: x.latitude, lng: x.longitude, address: x.address } });
      continue;
    }

    const g = await geocodeEntry(x);
    if (!g) {
      noGeocode.push(x.name);
      await sleep(200);
      continue;
    }
    const dist = haversine(+x.latitude, +x.longitude, g.lat, g.lng);
    if (dist > 150) {
      const before = { lat: x.latitude, lng: x.longitude };
      x.latitude = fmt(g.lat);
      x.longitude = fmt(g.lng);
      changes.push({ name: x.name, source: 'geocode', distM: Math.round(dist), before, after: { lat: x.latitude, lng: x.longitude } });
    }
    await sleep(200);
    if ((i + 1) % 50 === 0) console.error(`progress ${i + 1}/${seed.length}`);
  }

  writeSeed(seed);

  const reportPath = path.join(__dirname, 'address-fix-report.json');
  fs.writeFileSync(reportPath, JSON.stringify({ changes, noGeocode }, null, 2));

  console.log('Updated bidet seed');
  console.log('Changes:', changes.length, '(manual:', changes.filter((c) => c.source === 'manual').length + ')');
  console.log('No geocode:', noGeocode.length, noGeocode.slice(0, 20));
})();
