// What campus people say: profiles (name, year, major), overheard NPC–NPC chatter, tour-guide lines, and the little
// branching conversations you can have with anyone (directions are computed from the real building footprints).
//   const talk = createTalk(data, places)
//   talk.profile(agent) -> { name, sub, year, major, home }
//   talk.conversation(profile, ctx, opts) -> node { text, choices: [{ label, next() -> node | null }] }
//   talk.chat(ctx)   talk.bye()   talk.tour(x, z)   talk.tourFact()
// ctx = { hour, weather, x, z, warm, weekend, game, hoops }
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const hpick = (a, h) => a[Math.floor(h * a.length) % a.length];

const NAMES = ['Maya', 'Ethan', 'Priya', 'Jacob', 'Sofia', 'Aiden', 'Olivia', 'Arjun', 'Emma', 'Lucas', 'Ava', 'Noah', 'Mia', 'Wei', 'Isabella', 'Liam', 'Zara', 'Mateo',
  'Chloe', 'Daniel', 'Grace', 'Ben', 'Hannah', 'Omar', 'Lily', 'Ryan', 'Aaliyah', 'Tyler', 'Mei', 'Jordan', 'Nora', 'Caleb', 'Ananya', 'Josh', 'Elena', 'Kevin',
  'Sarah', 'Marcus', 'Leah', 'Sam', 'Fatima', 'Owen', 'Julia', 'Diego', 'Abby', 'Nathan', 'Riya', 'Cole', 'Emily', 'Jin', 'Kayla', 'Andre', 'Megan', 'Luis'];
const YEARS = ['freshman', 'sophomore', 'junior', 'senior', 'grad student'];
const MAJORS = [
  ['Mechanical Engineering', 'ME 270 statics has taken over my life.'],
  ['Computer Science', 'CS 251 projects are no joke.'],
  ['Aeronautical & Astronautical Engineering', 'Cradle of Astronauts, right? No pressure.'],
  ['Nursing', 'Clinicals start at 6 a.m., so… coffee.'],
  ['Hospitality & Tourism Management', 'I basically live in Marriott Hall.'],
  ['Agricultural Economics', 'Ag school is honestly the best-kept secret here.'],
  ['Industrial Engineering', 'Grissom Hall is my second home.'],
  ['Biology', 'Lilly Hall labs, every single day.'],
  ['Management', 'Krannert all the way.'],
  ['Data Science', 'The new DSAI building is so nice.'],
  ['Chemical Engineering', 'Forney Hall… we have a complicated relationship.'],
  ['Elementary Education', 'Student teaching next semester!'],
  ['Electrical Engineering', 'MSEE at 2 a.m. hits different.'],
  ['Political Science', 'Lots of reading. Lots.'],
  ['Pharmacy', 'Six years, but it’s worth it.'],
  ['Animal Sciences', 'Pre-vet. The cows at the farm are the best.'],
  ['Professional Flight', 'I fly out of the airport most mornings.'],
  ['Construction Management', 'Knoy Hall crew.'],
  ['Psychology', 'I’m in the psych building half the week.'],
  ['Civil Engineering', 'Hampton Hall, concrete canoe team.'],
  ['Biomedical Engineering', 'Jischke Hall is gorgeous inside.'],
  ['Computer Engineering', 'ECE 270 is my whole personality right now.'],
];
const HOMES = ['Cary Quad', 'Earhart', 'Hillenbrand', 'Windsor', 'Shreve', 'Meredith', 'Owen', 'Tarkington', 'Wiley', 'Harrison', 'Honors College', 'McCutcheon',
  'First Street Towers', 'an apartment on Chauncey', 'a co-op', 'Hawkins'];

const DIR8 = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const short = (n) => String(n).replace(/\s*\([A-Z0-9]+\)\s*$/, '').replace(/^Purdue\s+/, '').trim();
const FAMOUS = /Wilmeth|Lawson|Armstrong|Memorial Union|Student Union|Hicks|Stewart Center|Elliott|Physics|Materials Science|Krannert|Beering|Recreational Sports|Dining Court|Windsor|Earhart|Hillenbrand|Mathematical Sciences|Electrical Engineering|Mechanical Engineering|Hovde|Knoy|Wetherill|Brown Lab|Haas|University Hall|Stanley Coulter|Recitation|Lilly|Pao|Data Science|Chaney|Forney|Hampton|Grissom|Potter|Bell Tower|Book Store|Mackey|Ross/i;
const FACTS = [
  [/Bell Tower/i, 'The Bell Tower — a gift from the Class of 1948. Its bells play the fight song.'],
  [/Armstrong/i, 'Neil Armstrong Hall — named for the Purdue alum who first walked on the Moon. That’s his statue out front.'],
  [/Hovde/i, 'Hovde Hall — the administration building, named after President Frederick Hovde.'],
  [/Elliott/i, 'Elliott Hall of Music — one of the largest proscenium theaters in the country, about six thousand seats.'],
  [/Memorial Union|Student Union/i, 'The Purdue Memorial Union — built as a memorial to students who served in World War I.'],
  [/Hicks/i, 'Hicks Undergraduate Library — it’s underground, so the Mall above it stays green.'],
  [/Wilmeth|WALC/i, 'The Wilmeth Active Learning Center, “the WALC” — opened in 2017, classrooms plus the library.'],
  [/Lawson/i, 'Lawson Hall — home of Computer Science.'],
  [/Stewart/i, 'Stewart Center — the Purdue Libraries and loads of event space.'],
  [/Physics/i, 'The Physics Building — big lecture halls, lots of first-year classes.'],
  [/Ross/i, 'Ross–Ade Stadium — home of Boilermaker football since 1924.'],
  [/Mackey/i, 'Mackey Arena — Boilermaker basketball. The Paint Crew student section gets loud.'],
  [/Krannert/i, 'Krannert — the Daniels School of Business lives here.'],
  [/Book Store/i, 'University Book Store — grab some black and gold on your way.'],
  [/Recreational Sports|Córdova|Cordova/i, 'The Co-Rec — huge gym, pools, climbing wall.'],
  [/Dining Court/i, 'One of our dining courts — all-you-can-eat with a meal swipe.'],
];
const TOUR_FACTS = [
  'Purdue was founded in 1869 and named after John Purdue — he’s buried right on Memorial Mall.',
  'Purdue is called the “Cradle of Astronauts” — more than two dozen alumni have flown in space.',
  'The Boilermaker Special is our official mascot — a real locomotive replica on a truck chassis.',
  'Running through every campus fountain is a classic Purdue tradition. Not recommended in December.',
  'The “Unfinished Block P” sculpture means your education is never finished.',
  'Breakfast Club on game days is… an experience. Costumes encouraged.',
  'Purdue Pete has been around since the 1940s — he started as a bookstore logo.',
];
const CHAT = [
  'Wiley or Earhart tonight?', 'Did you finish the lab write-up?', 'My project is due at midnight…', 'Who’s driving to Meijer later?', 'The bus was packed again.',
  'Every room in the WALC was booked.', 'We should get Triple XXX this weekend.', 'Did you see the Boilermaker Special go by?', 'My TA cancelled office hours. Again.',
  'Is the Co-Rec open late tonight?', 'I need a nap. A long one.', 'Wait, the exam is in Elliott?', 'I swear my alarm didn’t go off.', 'Have you started the reading?',
  'That lecture went so fast.', 'Let’s study in Hicks after this.', 'Did you get your parking permit sorted?', 'Group project meeting at seven?', 'Purdue Pete waved at me!',
  'I love this campus in the evening.', 'The line at the Union was insane.', 'Okay but have you tried the Ford breakfast?', 'I got the internship!', 'No way!',
  'Same.', 'Honestly, yeah.', 'Haha, stop.', 'Literally me.', 'Wait, really?', 'That’s wild.', 'I’m so ready for the weekend.',
];
const BYE = ['See ya!', 'Boiler Up!', 'Take care!', 'Later!', 'Have a good one!', 'Catch you around!'];

export function createTalk(data, places) {
  // named buildings (centroids) for directions and tour stops
  const B = [];
  for (const b of data.buildings) {
    if (!b.n || b.k === 'house' || b.lm === 'greek') continue;
    let x = 0, z = 0; const n = b.p.length / 2; for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; z += b.p[i + 1]; }
    B.push({ n: short(b.n), full: b.n, x: x / n, z: z / n, famous: FAMOUS.test(b.n) });
  }
  const L = data.landmarks || {};
  if (L.engineeringFountain) B.push({ n: 'the Engineering Fountain', full: 'Engineering Fountain', x: L.engineeringFountain.x, z: L.engineeringFountain.z, famous: true, open: true });
  if (L.bellTower) B.push({ n: 'the Bell Tower', full: 'Bell Tower', x: L.bellTower.x, z: L.bellTower.z, famous: true, open: true });
  const dining = B.filter((b) => /Dining Court|Windsor Halls|Earhart Hall|Hillenbrand Hall/.test(b.full));
  const nearest = (x, z, list, maxD = 1e9, skip = null) => { let best = null, bd = maxD; for (const b of list) { if (b === skip) continue; const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; } } return best; };
  const compass = (dx, dz) => DIR8[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
  const directions = (c, target) => {
    const dx = target.x - c.x, dz = target.z - c.z, d = Math.hypot(dx, dz);
    const mins = Math.max(1, Math.round(d / 80));
    const mid = nearest(c.x + dx * 0.5, c.z + dz * 0.5, B.filter((b) => b.famous || b.open), d * 0.35, target);
    const via = mid && Math.hypot(mid.x - c.x, mid.z - c.z) > 30 && Math.hypot(mid.x - target.x, mid.z - target.z) > 30 ? ` — you’ll pass ${mid.n}` : '';
    if (d < 60) return `${cap(target.n)}? It’s right there, just ${compass(dx, dz)} of us.`;
    return `${cap(target.n)}? Head ${compass(dx, dz)}, about ${Math.round(d / 10) * 10} metres${via}. Maybe ${mins} minute${mins > 1 ? 's' : ''} on foot.`;
  };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const factFor = (b) => { for (const [re, f] of FACTS) if (re.test(b.full)) return f; return null; };
  const month = () => new Date().getMonth() + 1;
  const finals = () => { const m = month(), d = new Date().getDate(); return (m === 12 && d >= 6 && d <= 20) || (m === 5 && d <= 10); };

  const profile = (a) => {
    if (a.prof) return a.prof;
    const h = a.key || Math.random();
    const name = hpick(NAMES, h), year = hpick(YEARS, (h * 7.13) % 1), mj = hpick(MAJORS, (h * 13.7) % 1), home = hpick(HOMES, (h * 3.31) % 1);
    a.prof = { name, year, major: mj[0], majorLine: mj[1], home, sub: a.club ? 'Student org · handing out flyers' : `${cap(year)} · ${mj[0]}` };
    return a.prof;
  };
  const greeting = (p, c, o) => {
    const h = c.hour, w = c.weather;
    if (o.club) return pick(['Hi! Want a flyer? We meet Thursdays in the Union.', 'Hey! Have you heard of our club? Free pizza at the first meeting!', 'Hi there! We’re recruiting — no experience needed.']);
    const hi = h < 4 || h >= 22 ? pick(['Hey. You’re up late too?', 'Oh — hi. Late one?', 'Hey! Can’t sleep either?']) : h < 11 ? pick(['Morning!', 'Oh, hey — morning.', 'Hi! Early start?']) : h < 17 ? pick(['Hey!', 'Hi!', 'Oh — hey there.', 'What’s up?']) : pick(['Hey, evening!', 'Hi! Long day?', 'Hey, what’s up?']);
    const extra = [];
    if (w === 'rain' || w === 'storm') extra.push('Can you believe this rain?', 'I’m soaked.');
    else if (w === 'snow') extra.push('The snow on the Mall looks unreal.', 'Watch out, the paths are slippery.');
    else if (!c.warm) extra.push('It’s freezing today.', 'Indiana cold is no joke.');
    else extra.push('Gorgeous day, right?');
    if (finals()) extra.push('Finals week is destroying me.', 'Two more finals and I’m free.');
    if (c.game) extra.push('Boiler Up! You going to the game?');
    if (c.hoops) extra.push('You going to Mackey tonight?');
    if (o.sitting) extra.push('Just taking a break between classes.');
    return `${hi} ${pick(extra)}`;
  };
  const end = (text) => ({ text, choices: [] });
  const conversation = (p, c, o) => {
    const target = (() => { const far = B.filter((b) => { const d = Math.hypot(b.x - c.x, b.z - c.z); return b.famous && d > 70 && d < 650; }); return far.length ? pick(far) : nearest(c.x, c.z, B, 1e9); })();
    const meal = c.hour >= 7 && c.hour < 10 ? 'breakfast' : c.hour < 15 ? 'lunch' : 'dinner';
    const dc = nearest(c.x, c.z, dining);
    const food = () => ({
      text: dc ? `For ${meal}? Try ${dc.n}. ${directions(c, dc).replace(/^[^?]+\?\s*/, '')} ${pick(['The stir-fry is solid.', 'Get there before the rush.', 'Their dessert bar is dangerous.'])}` : `The Union food court is your best bet for ${meal}.`,
      choices: [{ label: 'Thanks!', next: () => end(pick(['No problem — enjoy!', 'Anytime. Boiler Up!'])) }],
    });
    const major = () => ({
      text: `I’m a ${p.year} in ${p.major}. ${p.majorLine}`,
      choices: [
        { label: 'How are classes going?', next: () => end(finals() ? pick(['Ask me after finals.', 'Surviving. Barely. Good luck to you too!']) : pick(['Busy, but good!', 'Midterms were rough, but I’m hanging in there.', 'Honestly? Pretty fun this semester.'])) },
        { label: 'Where do you live?', next: () => end(`${cap(p.home)}. ${pick(['It’s alright!', 'Love it, honestly.', 'The walk to class is long though.'])}`) },
      ],
    });
    const boiler = () => ({
      text: pick(['Boiler Up! Hammer down!', 'Boiler Up!', 'Hammer down! Boiler Up!']),
      choices: [
        { label: 'Seen the Boilermaker Special around?', next: () => end(pick(['It was by Stewart Center earlier!', 'Not today, but you’ll hear the whistle.', 'Supposedly there are golden ones hidden around campus…'])) },
        { label: c.warm ? 'Going to any games?' : 'Going to Mackey this season?', next: () => end(pick(['Wouldn’t miss it — Paint Crew!', 'If I can get tickets!', 'Every home game.'])) },
      ],
    });
    const dirNode = () => ({ text: directions(c, target), choices: [{ label: 'Thanks!', next: () => end(pick(['No problem. Boiler Up!', 'You got it!', 'Good luck!'])) }, { label: 'Where’s good to eat?', next: food }] });
    return {
      text: greeting(p, c, o),
      choices: o.club
        ? [{ label: 'Sure, I’ll take one.', next: () => end('Awesome! See you Thursday!') }, { label: 'What does your club do?', next: () => end(pick(['We build rockets. Small ones. Mostly.', 'Service projects around Lafayette — super chill.', 'Board games and free food, honestly.'])) }, { label: 'Not right now, thanks.', next: () => end('No worries — have a good one!') }]
        : [{ label: 'What’s your major?', next: major }, { label: `Where’s ${target.n}?`, next: dirNode }, { label: 'Boiler Up!', next: boiler }],
    };
  };
  const chat = (c) => {
    const extra = [];
    if (c && finals()) extra.push('Two finals tomorrow. Send help.', 'Dead week is a lie.', 'My flight home is Friday!');
    if (c && c.game) extra.push('Ross–Ade is gonna be loud today!', 'Tailgate at noon?');
    if (c && c.hoops) extra.push('Mackey tonight?', 'Paint Crew, let’s go!');
    if (c && (c.weather === 'rain' || c.weather === 'storm')) extra.push('I left my umbrella in Lawson.');
    if (c && c.weather === 'snow') extra.push('Snowball fight on the Mall later?');
    if (c && c.hour >= 11 && c.hour < 13.5) extra.push('I’m starving. Lunch?');
    return extra.length && Math.random() < 0.35 ? pick(extra) : pick(CHAT);
  };
  const tour = (x, z) => {
    const b = nearest(x, z, B.filter((q) => q.famous || q.open), 90) || nearest(x, z, B, 70);
    if (!b) return pick(TOUR_FACTS);
    return factFor(b) || `This is ${b.n}.${Math.random() < 0.5 ? ' Lots of classes in there.' : ''}`;
  };
  return { profile, conversation, chat, bye: () => pick(BYE), tour, tourFact: () => pick(TOUR_FACTS) };
}
