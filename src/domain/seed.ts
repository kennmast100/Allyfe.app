import type { Admin, AppState, Artisan, Client, Rep, Supervisor, User, Vendor } from './types';

export const STATE_VERSION = 10;

const D = 24 * 3600_000;

type ArtisanSeed = Omit<Artisan, 'role' | 'verification' | 'city' | 'kind' | 'teamMembers' | 'apprentices' | 'specialisations'> &
  Partial<Pick<Artisan, 'verification' | 'city' | 'kind' | 'teamMembers' | 'apprentices' | 'teamName' | 'specialisations'>>;
function artisan(a: ArtisanSeed): Artisan {
  return {
    role: 'artisan',
    city: 'Port Harcourt',
    kind: 'individual',
    teamMembers: [],
    apprentices: [],
    specialisations: [],
    verification: { status: 'verified', files: { id: 'room', selfie: 'room', w1: 'cabinet', w2: 'wardrobe', w3: 'ceiling' } },
    ...a,
  };
}
const vendorDocs = { status: 'verified' as const, files: { cac: 'room', shop: 'room', owner: 'room', w1: 'room' } };

/**
 * The demo data the app starts with: everyone is in Port Harcourt, with no jobs yet,
 * so each flow can be tried from the start. One client, one verified artisan for every
 * service, four market vendors (each material service has at least two of them, so
 * combined quotations work), the representative for those markets, a supervisor and the admin.
 */
export function seedState(now = Date.now()): AppState {
  const clients: Client[] = [
    { id: 'c-chioma', role: 'client', city: 'Port Harcourt', name: 'Chioma Adiele', phone: '0803 100 0001', area: 'Old GRA, Port Harcourt', bank: 'GTBank •••• 0001', avatar: { bg: '#FFE4E0', skin: '#6B3F22', hair: 'long', shirt: '#14B8A6' } },
  ];
  const artisans: Artisan[] = [
    // Home services
    artisan({ id: 'a-plumber', name: 'Ibrahim Sani', phone: '0803 100 1001', trade: 'Plumber', categories: ['Plumber'], specialisations: ['Pipe installation', 'Bathroom fittings', 'Water systems', 'Repairs'], rating: 4.8, ratingCount: 42, jobsDone: 45, area: 'D-Line, Port Harcourt', years: 11, bio: 'Leaks, water systems and bathroom fittings.', avatar: { bg: '#E0F2FE', skin: '#7A4A2A', hair: 'short', shirt: '#0369A1' }, work: ['tiles'], bank: 'First Bank •••• 1001' }),
    artisan({ id: 'a-woodworker', name: 'Emeka Uche', phone: '0803 100 1002', trade: 'Woodworker', categories: ['Woodworker'], specialisations: ['Kitchen cabinets', 'Wardrobes', 'Carpentry', 'Furniture making'], rating: 4.9, ratingCount: 60, jobsDone: 64, area: 'Rumuola, Port Harcourt', years: 9, bio: 'Kitchen cabinets, wardrobes, doors and furniture.', avatar: { bg: '#FDE7C7', skin: '#6B3F22', hair: 'hat', shirt: '#0E1F3B', vest: true }, work: ['cabinet', 'wardrobe'], bank: 'Access •••• 1002' }),
    artisan({ id: 'a-electrician', name: 'Chidi Amadi', phone: '0803 100 1003', trade: 'Electrician', categories: ['Electrician'], specialisations: ['House wiring', 'Lighting', 'Electrical installations', 'Repairs'], rating: 4.8, ratingCount: 51, jobsDone: 55, area: 'Trans-Amadi, Port Harcourt', years: 7, bio: 'House wiring, lighting, inverters and fault finding.', avatar: { bg: '#DBEAFE', skin: '#5A3420', hair: 'hat', shirt: '#1F2937', vest: true }, work: ['solar', 'room'], bank: 'UBA •••• 1003' }),
    artisan({ id: 'a-painter', name: 'Blessing Okoro', phone: '0803 100 1004', trade: 'Painter', categories: ['Painter'], specialisations: ['Interior painting', 'Exterior painting', 'Decorative finishes'], rating: 4.7, ratingCount: 33, jobsDone: 36, area: 'GRA Phase 2, Port Harcourt', years: 6, bio: 'Interior and exterior painting, wall finishes.', avatar: { bg: '#EDE9FE', skin: '#6B3F22', hair: 'long', shirt: '#7C3AED' }, work: ['room'], bank: 'GTBank •••• 1004' }),
    artisan({
      id: 'a-tiler', name: 'Tunde Bakare', phone: '0803 100 1005', trade: 'Tiler', categories: ['Tiler'], specialisations: ['Floor tiling', 'Wall tiling', 'Bathroom tiling'], rating: 4.7, ratingCount: 28, jobsDone: 30, area: 'Eliozu, Port Harcourt', years: 8, bio: 'Floor and wall tiling, bathrooms. A team of four for bigger jobs.',
      avatar: { bg: '#DCFCE7', skin: '#5A3420', hair: 'hat', shirt: '#15803D', vest: true }, work: ['tiles'], bank: 'Fidelity •••• 1005',
      kind: 'team', teamName: 'Bakare Tiling Team', teamMembers: ['Tunde Bakare', 'Sola Bakare', 'Musa Ibrahim', 'Peter Eze'],
    }),
    artisan({ id: 'a-pop', name: 'Uche Nnadi', phone: '0803 100 1006', trade: 'POP Installer', categories: ['POP Installer'], specialisations: ['POP ceilings', 'Cornices', 'Ceiling designs'], rating: 4.6, ratingCount: 24, jobsDone: 26, area: 'Rumuokwuta, Port Harcourt', years: 6, bio: 'POP ceilings, cornices and ceiling designs with lighting points.', avatar: { bg: '#F1F5F9', skin: '#7A4A2A', hair: 'short', shirt: '#334155' }, work: ['ceiling'], bank: 'Zenith •••• 1006' }),
    artisan({ id: 'a-welder', name: 'Musa Danjuma', phone: '0803 100 1007', trade: 'Welder', categories: ['Welder'], specialisations: ['Gates', 'Burglary proofs', 'Railings', 'Metal fabrication'], rating: 4.7, ratingCount: 30, jobsDone: 33, area: 'Woji, Port Harcourt', years: 10, bio: 'Gates, burglary proofs, railings and staircases.', avatar: { bg: '#FEF3C7', skin: '#7A4A2A', hair: 'hat', shirt: '#1F2937', vest: true }, work: ['room'], bank: 'Zenith •••• 1007' }),
    artisan({ id: 'a-aluminium', name: 'Kingsley Ogbonna', phone: '0803 100 1008', trade: 'Aluminium Fabricator', categories: ['Aluminium Fabricator'], specialisations: ['Aluminium windows', 'Aluminium doors', 'Partitions'], rating: 4.6, ratingCount: 19, jobsDone: 21, area: 'Rumuokoro, Port Harcourt', years: 7, bio: 'Sliding windows, aluminium doors and office partitions.', avatar: { bg: '#E2E8F0', skin: '#5A3420', hair: 'short', shirt: '#475569' }, work: ['room'], bank: 'Sterling •••• 1008' }),
    artisan({ id: 'a-glass', name: 'Ikenna Obi', phone: '0803 100 1009', trade: 'Glass Installer', categories: ['Glass Installer'], specialisations: ['Glass doors', 'Mirrors', 'Shower cubicles', 'Glass partitions'], rating: 4.7, ratingCount: 22, jobsDone: 24, area: 'Rumuigbo, Port Harcourt', years: 7, bio: 'Shower cubicles, mirrors, glass doors and partitions.', avatar: { bg: '#EDE9FE', skin: '#7A4A2A', hair: 'short', shirt: '#6D28D9' }, work: ['room'], bank: 'GTBank •••• 1009' }),
    artisan({
      id: 'a-cleaner', name: 'Joy Ekpo', phone: '0803 100 1010', trade: 'Cleaner', categories: ['Cleaner'], specialisations: ['Domestic cleaning', 'Commercial cleaning', 'Post-construction cleaning'], rating: 4.9, ratingCount: 37, jobsDone: 40, area: 'Elelenwo, Port Harcourt', years: 4, bio: 'Deep cleaning for homes, offices and after building work.',
      avatar: { bg: '#DCFCE7', skin: '#6B3F22', hair: 'wrap', shirt: '#0F766E' }, work: ['room'], bank: 'Moniepoint •••• 1010', kind: 'team', teamName: 'Sparkle Cleaning Crew', teamMembers: ['Joy Ekpo', 'Esther Ekpo', 'Mary Bassey'],
    }),
    artisan({ id: 'a-ac', name: 'Kelechi Nwankwo', phone: '0803 100 1011', trade: 'AC Technician', categories: ['AC Technician'], specialisations: ['AC installation', 'AC servicing', 'AC repairs'], rating: 4.8, ratingCount: 40, jobsDone: 43, area: 'Ada George, Port Harcourt', years: 8, bio: 'Split and window AC installation, gas refill and servicing.', avatar: { bg: '#E0F2FE', skin: '#5A3420', hair: 'short', shirt: '#0284C7' }, work: ['room'], bank: 'UBA •••• 1011' }),
    artisan({ id: 'a-builder', name: 'Segun Alabi', phone: '0803 100 1012', trade: 'Builder', categories: ['Builder'], specialisations: ['Building construction', 'Blockwork', 'Renovations'], rating: 4.6, ratingCount: 18, jobsDone: 20, area: 'Eneka, Port Harcourt', years: 12, bio: 'Fences, extensions and renovations from foundation to roofing.', avatar: { bg: '#FDE7C7', skin: '#5A3420', hair: 'hat', shirt: '#B45309', vest: true }, work: ['room'], bank: 'First Bank •••• 1012' }),
    // Lifestyle essentials: workmanship only, they bring their own products.
    artisan({ id: 'a-drycleaner', name: 'Nkechi Eze', phone: '0803 100 1013', trade: 'Dry Cleaner', categories: ['Dry Cleaner'], specialisations: ['Dry cleaning', 'Laundry and ironing', 'Pick-up and delivery', 'Duvets and curtains'], rating: 4.7, ratingCount: 45, jobsDone: 48, area: 'Rumuibekwe, Port Harcourt', years: 5, bio: 'Dry cleaning and laundry with pick-up and delivery across Port Harcourt.', avatar: { bg: '#ECFEFF', skin: '#6B3F22', hair: 'wrap', shirt: '#0E7490' }, work: ['room'], bank: 'Opay •••• 1013' }),
    artisan({ id: 'a-barber', name: 'Tobi Wokocha', phone: '0803 100 1014', trade: 'Barber', categories: ['Barber'], specialisations: ['Haircuts', 'Beard grooming', 'Home service', "Children's haircuts"], rating: 4.8, ratingCount: 52, jobsDone: 55, area: 'Rumuola, Port Harcourt', years: 6, bio: 'Clean fades and beard shaping. I come to your home or office with sterilised clippers.', avatar: { bg: '#FEE2E2', skin: '#5A3420', hair: 'short', shirt: '#B91C1C' }, work: ['room'], bank: 'Opay •••• 1014' }),
    artisan({ id: 'a-hair', name: 'Funke Ogunleye', phone: '0803 100 1015', trade: 'Hairdresser', categories: ['Hairdresser'], specialisations: ['Braids', 'Weaves and wigs', 'Natural hair', 'Relaxing and styling'], rating: 4.7, ratingCount: 39, jobsDone: 41, area: 'Trans-Amadi, Port Harcourt', years: 9, bio: 'Knotless braids, wig installs and natural hair care, at your home or my salon.', avatar: { bg: '#FCE7F3', skin: '#7A4A2A', hair: 'wrap', shirt: '#BE185D' }, work: ['room'], bank: 'Access •••• 1015' }),
    artisan({ id: 'a-nails', name: 'Amaka Nwosu', phone: '0803 100 1016', trade: 'Nail Technician', categories: ['Nail Technician'], specialisations: ['Manicure', 'Pedicure', 'Acrylic and gel nails', 'Nail art'], rating: 4.9, ratingCount: 31, jobsDone: 33, area: 'Woji, Port Harcourt', years: 4, bio: 'Home manicure and pedicure, gel and acrylic sets.', avatar: { bg: '#FAE8FF', skin: '#6B3F22', hair: 'long', shirt: '#A21CAF' }, work: ['room'], bank: 'Kuda •••• 1016' }),
    artisan({ id: 'a-makeup', name: 'Ibiere Briggs', phone: '0803 100 1017', trade: 'Makeup Artist', categories: ['Makeup Artist'], specialisations: ['Bridal makeup', 'Event makeup', 'Gele tying'], rating: 4.8, ratingCount: 27, jobsDone: 29, area: 'Peter Odili Road, Port Harcourt', years: 5, bio: 'Bridal and event makeup, gele tying. I come to you.', avatar: { bg: '#FFF1F2', skin: '#5A3420', hair: 'long', shirt: '#E11D48' }, work: ['room'], bank: 'Wema •••• 1017' }),
    artisan({ id: 'a-tailor', name: 'Ebiere Dappa', phone: '0803 100 1018', trade: 'Tailor', categories: ['Tailor'], specialisations: ['Native wear', 'Suits', 'Alterations and repairs', 'Ladies’ wear'], rating: 4.7, ratingCount: 34, jobsDone: 37, area: 'Diobu, Port Harcourt', years: 10, bio: 'Native wear, suits and alterations. Measurements taken at your home.', avatar: { bg: '#FEF9C3', skin: '#7A4A2A', hair: 'wrap', shirt: '#A16207' }, work: ['room'], bank: 'Polaris •••• 1018' }),
    artisan({ id: 'a-massage', name: 'Victor Iwu', phone: '0803 100 1019', trade: 'Massage Therapist', categories: ['Massage Therapist'], specialisations: ['Relaxation massage', 'Deep tissue', 'Home service'], rating: 4.8, ratingCount: 23, jobsDone: 25, area: 'Rumuodara, Port Harcourt', years: 5, bio: 'Relaxation and deep tissue massage at your home, with my own table and oils.', avatar: { bg: '#F0FDF4', skin: '#5A3420', hair: 'short', shirt: '#166534' }, work: ['room'], bank: 'Kuda •••• 1019' }),
  ];
  const vendors: Vendor[] = [
    { id: 'v-mile3', role: 'vendor', city: 'Port Harcourt', market: 'Mile 3 Market', ownerName: 'Ngozi Eke', categories: ['Woodworker', 'Tiler', 'Painter', 'POP Installer', 'Builder', 'Welder'], name: 'Mile 3 Building Supplies', phone: '0803 100 2001', area: 'Mile 3, Port Harcourt', bank: 'UBA •••• 2001', avatar: { bg: '#DCFCE7', skin: '#6B3F22', hair: 'wrap', shirt: '#15803D' }, verification: vendorDocs },
    { id: 'v-oilmill', role: 'vendor', city: 'Port Harcourt', market: 'Oil Mill Market', ownerName: 'Musa Bello', categories: ['Electrician', 'Plumber', 'AC Technician', 'Tiler', 'Painter'], name: 'Oil Mill Electricals & Plumbing', phone: '0803 100 2002', area: 'Oil Mill, Port Harcourt', bank: 'Zenith •••• 2002', avatar: { bg: '#E0F2FE', skin: '#5A3420', hair: 'short', shirt: '#0369A1' }, verification: vendorDocs },
    { id: 'v-rumuokoro', role: 'vendor', city: 'Port Harcourt', market: 'Rumuokoro Market', ownerName: 'Peace Amadi', categories: ['Glass Installer', 'Aluminium Fabricator', 'Welder', 'Builder', 'Woodworker', 'POP Installer'], name: 'Rumuokoro Glass, Metal & Wood', phone: '0803 100 2003', area: 'Rumuokoro, Port Harcourt', bank: 'Access •••• 2003', avatar: { bg: '#EDE9FE', skin: '#7A4A2A', hair: 'long', shirt: '#6D28D9' }, verification: vendorDocs },
    { id: 'v-creekroad', role: 'vendor', city: 'Port Harcourt', market: 'Creek Road Market', ownerName: 'Tamuno George', categories: ['Electrician', 'Plumber', 'AC Technician', 'Glass Installer', 'Aluminium Fabricator'], name: 'Creek Road Hardware', phone: '0803 100 2004', area: 'Creek Road, Port Harcourt', bank: 'Fidelity •••• 2004', avatar: { bg: '#FEF3C7', skin: '#5A3420', hair: 'short', shirt: '#B45309' }, verification: vendorDocs },
  ];
  const reps: Rep[] = [
    { id: 'r-ifeoma', role: 'rep', city: 'Port Harcourt', name: 'Ifeoma Briggs', phone: '0803 100 3001', area: 'Mile 3, Port Harcourt', bank: '', markets: vendors.map((v) => v.market), rating: 4.7, ratingCount: 9, avatar: { bg: '#FEF3C7', skin: '#6B3F22', hair: 'long', shirt: '#F59E0B' } },
  ];
  // Allyfe supervisor: an experienced artisan an admin promoted. Inspects Premium jobs in Port Harcourt.
  const formerSunday = artisan({ id: 's-sunday', name: 'Sunday Amadi', phone: '0803 100 4001', trade: 'Tiler', categories: ['Tiler', 'Builder'], specialisations: ['Floor tiling', 'Bathroom tiling', 'Renovations'], rating: 4.9, ratingCount: 112, jobsDone: 118, area: 'Rumuigbo, Port Harcourt', years: 18, bio: 'Tiling and finishing for 18 years.', avatar: { bg: '#E0E7FF', skin: '#5A3420', hair: 'hat', shirt: '#4338CA', vest: true }, work: ['tiles'], bank: 'Zenith •••• 4001' });
  const supervisors: Supervisor[] = [formerSunday].map((a) => ({
    id: a.id, role: 'supervisor', name: a.name, phone: a.phone, avatar: a.avatar, area: a.area, city: a.city, bank: a.bank,
    trade: a.trade, categories: a.categories, years: a.years, inspections: 0, since: now - 60 * D, formerArtisan: a,
  }));
  // Allyfe staff: settles disputes, answers support and manages people.
  const admins: Admin[] = [
    { id: 'allyfe-admin', role: 'admin', city: 'Port Harcourt', name: 'Nnamdi Eze (Allyfe admin)', phone: '0803 100 0000', area: 'Allyfe office, GRA Phase 2', bank: '', avatar: { bg: '#DCFCE7', skin: '#5A3420', hair: 'short', shirt: '#0F766E' } },
  ];
  const users: Record<string, User> = {};
  [...clients, ...artisans, ...vendors, ...reps, ...supervisors, ...admins].forEach((u) => (users[u.id] = u));
  // Everyone Allyfe pays has a bank account confirmed in their own name (the payment provider's transfer recipient).
  for (const u of Object.values(users))
    if (u.role !== 'client' && u.role !== 'admin') u.payoutTo = { recipient: 'RCP_seed_' + u.id, accountName: u.role === 'vendor' ? u.ownerName : u.name };
  for (const sv of supervisors) if (sv.formerArtisan) sv.formerArtisan.payoutTo = users[sv.id].payoutTo;

  return {
    version: STATE_VERSION,
    sessionUserId: null,
    users,
    jobs: [],
    // A few sample posts so the Community feed has something to show: a carousel, a before & after, and stock.
    posts: [
      { id: 'p-tiles', authorId: 'a-tiler', image: 'room', media: ['room', 'tiles'], beforeAfter: true, place: 'Eliozu', text: 'Bathroom floor in Eliozu: old cracked tiles out, 60×60 matte grey in. Three days with the team. Slide to see the difference.', likes: ['a-plumber', 'c-chioma'], comments: [{ id: 'cm-t1', authorId: 'c-chioma', text: 'This is so clean! How much for a small bathroom?', at: now - 3 * 3600_000 }, { id: 'cm-t2', authorId: 'a-tiler', text: 'Post the job on Allyfe and I will send a quotation.', at: now - 2 * 3600_000 }], at: now - 5 * 3600_000 },
      { id: 'p-wood', authorId: 'a-woodworker', image: 'cabinet', media: ['cabinet', 'wardrobe', 'room'], place: 'Rumuola', text: 'Kitchen cabinets and a sliding wardrobe for one family in Rumuola. Swipe to see both rooms.', likes: ['a-painter'], comments: [], at: now - 26 * 3600_000 },
      { id: 'p-stock', authorId: 'v-mile3', image: 'tiles', media: ['tiles'], place: 'Mile 3 Market', text: 'Fresh stock of 60×60 floor tiles, matte grey and cream. Your Allyfe representative can pick them up for your job.', likes: [], comments: [], at: now - 30 * 3600_000, stock: { name: 'Floor tiles 60×60', price: 9500, unit: 'carton' } },
      { id: 'p-kitchen', authorId: 'a-plumber', image: 'kitchen', media: ['kitchen', 'stock-pipes'], place: 'Trans-Amadi', text: 'New kitchen sink, mixer tap and all the waste pipes for a restaurant in Trans-Amadi. No more leaks under the counter.', likes: ['c-chioma', 'a-tiler', 'a-builder'], comments: [{ id: 'cm-k1', authorId: 'c-chioma', text: 'Neat work! Do you fix water heaters too?', at: now - 7 * 3600_000 }, { id: 'cm-k2', authorId: 'a-plumber', text: 'Yes ma, heaters and pumping machines.', at: now - 6.5 * 3600_000 }], at: now - 8 * 3600_000 },
      { id: 'p-gate', authorId: 'a-welder', image: 'gate', media: ['gate'], place: 'Rumuibekwe', text: 'Double swing gate with scroll work, primed and painted black. Built in the shop, fitted in one afternoon.', likes: ['a-aluminium', 's-sunday'], comments: [], at: now - 11 * 3600_000 },
      { id: 'p-braids', authorId: 'a-hair', image: 'braids', media: ['braids'], place: 'D-Line', text: 'Knotless braids, waist length, gold cuffs. Booked through Allyfe, done at the client\'s home.', likes: ['a-nails', 'a-makeup', 'c-chioma', 'a-barber'], comments: [{ id: 'cm-b1', authorId: 'a-makeup', text: 'We should do a bridal package together!', at: now - 3 * 3600_000 }], at: now - 4 * 3600_000 },
      { id: 'p-ac', authorId: 'a-ac', image: 'ac', media: ['ac', 'lights'], place: 'Old GRA', text: 'Two split units serviced and regassed in Old GRA. Cold air again before the heat comes back.', likes: ['c-chioma'], comments: [], at: now - 14 * 3600_000 },
      { id: 'p-paint', authorId: 'a-painter', image: 'paint', media: ['room', 'paint'], beforeAfter: true, place: 'Woji', text: 'Living room in Woji: tired cream walls to deep teal with a white ceiling line. Slide to compare.', likes: ['a-pop', 'a-tiler', 'c-chioma'], comments: [{ id: 'cm-p1', authorId: 'a-pop', text: 'That ceiling line is sharp 👌', at: now - 9 * 3600_000 }], at: now - 10 * 3600_000 },
      { id: 'p-stock-pipes', authorId: 'v-oilmill', image: 'stock-pipes', media: ['stock-pipes'], place: 'Oil Mill Market', text: 'PVC pipes in stock: ½ inch to 4 inch, pressure rated. Plumbers on Allyfe get them delivered with the job.', likes: ['a-plumber'], comments: [], at: now - 16 * 3600_000, stock: { name: 'PVC pipe 2 inch, 6 m', price: 3800, unit: 'length' } },
      { id: 'p-nails', authorId: 'a-nails', image: 'nails', media: ['nails', 'makeup'], place: 'GRA Phase 2', text: 'Gel set with gold tips for a wedding guest. Makeup by my sister on Allyfe.', likes: ['a-makeup', 'a-hair'], comments: [], at: now - 19 * 3600_000 },
      { id: 'p-stock-paint', authorId: 'v-rumuokoro', image: 'stock-paint', media: ['stock-paint'], place: 'Rumuokoro', text: 'Emulsion and gloss paint, 20 litre buckets, all colours mixed on the spot.', likes: ['a-painter'], comments: [{ id: 'cm-sp1', authorId: 'a-painter', text: 'Do you have the teal from my Woji job?', at: now - 20 * 3600_000 }], at: now - 22 * 3600_000, stock: { name: 'Emulsion paint 20 L', price: 28500, unit: 'bucket' } },
      { id: 'p-window', authorId: 'a-aluminium', image: 'window', media: ['window', 'gate'], place: 'Rumuola', text: 'Sliding aluminium windows with tinted glass, fitted with Ikenna. Quiet and dust proof.', likes: ['a-glass', 'a-builder'], comments: [], at: now - 28 * 3600_000 },
      { id: 'p-tailor', authorId: 'a-tailor', image: 'tailor', media: ['tailor'], place: 'Diobu', text: 'Agbada with gold embroidery, sewn in five days for a chieftaincy ceremony.', likes: ['c-chioma', 'a-barber', 'a-massage'], comments: [{ id: 'cm-ta1', authorId: 'c-chioma', text: 'Beautiful! How early should I book for December?', at: now - 30 * 3600_000 }], at: now - 32 * 3600_000 },
      { id: 'p-stock-cables', authorId: 'v-oilmill', image: 'stock-cables', media: ['stock-cables', 'lights'], place: 'Oil Mill Market', text: 'Original 2.5 mm and 4 mm cables, sockets and switches. Electricians: ask your rep for this week\'s price.', likes: ['a-electrician'], comments: [], at: now - 36 * 3600_000, stock: { name: 'Cable 2.5 mm, 100 m', price: 42000, unit: 'roll' } },
      { id: 'p-lights', authorId: 'a-electrician', image: 'lights', media: ['lights', 'ceiling'], place: 'Peter Odili Road', text: 'Full rewiring and pendant lights for a new lounge on Peter Odili Road.', likes: ['a-pop', 'a-ac'], comments: [], at: now - 40 * 3600_000 },
      { id: 'p-blocks', authorId: 'a-builder', image: 'blocks', media: ['blocks'], place: 'Eliozu', text: 'Fence wall going up in Eliozu: 9 inch blocks, 40 courses so far. Plastering next week.', likes: ['a-welder', 'a-tiler'], comments: [], at: now - 48 * 3600_000 },
      { id: 'p-stock-blocks', authorId: 'v-creekroad', image: 'blocks', media: ['blocks', 'stock-cables'], place: 'Creek Road', text: 'Cement, sand and 9 inch blocks ready for delivery anywhere in Port Harcourt.', likes: ['a-builder'], comments: [], at: now - 52 * 3600_000, stock: { name: 'Cement 50 kg', price: 9800, unit: 'bag' } },
      { id: 'p-clean', authorId: 'a-cleaner', image: 'clean', media: ['clean', 'bathroom'], beforeAfter: true, place: 'Rumuokwurushi', text: 'After-move-out deep clean: tiles scrubbed, mirrors and taps shining. Slide to see before and after.', likes: ['c-chioma', 'a-tiler'], comments: [], at: now - 56 * 3600_000 },
      { id: 'p-laundry', authorId: 'a-drycleaner', image: 'laundry', media: ['laundry'], place: 'Ada George', text: 'Suits and native wear cleaned and pressed, picked up and returned the next day.', likes: ['a-tailor'], comments: [], at: now - 60 * 3600_000 },
    ],
    wallets: {},
    txns: {},
    alerts: {},
    favourites: {},
    tickets: [],
    payouts: [],
    seq: 1000,
  };
}

/** A production database's first state: no demo people, posts or money. Admins come from `adminsFromEnv`. */
export function emptyState(admins: Admin[] = []): AppState {
  const users: Record<string, User> = {};
  for (const a of admins) users[a.id] = a;
  return { version: STATE_VERSION, sessionUserId: null, users, jobs: [], posts: [], wallets: {}, txns: {}, alerts: {}, favourites: {}, tickets: [], payouts: [], seq: 1000 };
}

const CITIES = ['Port Harcourt', 'Lagos', 'Abuja', 'Aba'] as const;
/**
 * Allyfe staff accounts, from the ADMIN_ACCOUNTS setting: `Name|phone|City`, several separated by `;`.
 * For example `Ada Obi|0803 000 0000|Aba`. The city is optional (Port Harcourt). They sign in with an SMS code.
 */
export function adminsFromEnv(raw: string | undefined, normalize: (p: string) => string | null): { admins: Admin[]; problems: string[] } {
  const admins: Admin[] = [];
  const problems: string[] = [];
  for (const part of (raw ?? '').split(';').map((x) => x.trim()).filter(Boolean)) {
    const [name, phoneRaw, cityRaw] = part.split('|').map((x) => x?.trim() ?? '');
    const phone = normalize(phoneRaw ?? '');
    const city = CITIES.find((c) => c.toLowerCase() === (cityRaw || 'Port Harcourt').toLowerCase());
    if (!name || !phone || !city) {
      problems.push(`ADMIN_ACCOUNTS entry "${part}" should be Name|phone|City (city: ${CITIES.join(', ')}).`);
      continue;
    }
    admins.push({ id: `admin-${phone.replace(/\D/g, '').slice(-10)}`, role: 'admin', name, phone: phoneRaw, city, area: `Allyfe office, ${city}`, bank: '', avatar: { bg: '#DCFCE7', skin: '#5A3420', hair: 'short', shirt: '#0F766E' } });
  }
  return { admins, problems };
}

/** Accounts offered on the sign-in screen (staging only). Everyone is in Port Harcourt. */
export const DEMO_ACCOUNTS: { id: string; note: string }[] = [
  { id: 'c-chioma', note: 'Client · post a job for any service' },
  { id: 'a-plumber', note: 'Plumber' },
  { id: 'a-woodworker', note: 'Woodworker' },
  { id: 'a-electrician', note: 'Electrician' },
  { id: 'a-painter', note: 'Painter' },
  { id: 'a-tiler', note: 'Tiler · team of 4' },
  { id: 'a-pop', note: 'POP installer' },
  { id: 'a-welder', note: 'Welder' },
  { id: 'a-aluminium', note: 'Aluminium fabricator' },
  { id: 'a-glass', note: 'Glass installer' },
  { id: 'a-cleaner', note: 'Cleaner · team of 3, workmanship only' },
  { id: 'a-ac', note: 'AC technician' },
  { id: 'a-builder', note: 'Builder' },
  { id: 'a-drycleaner', note: 'Dry cleaner · lifestyle, workmanship only' },
  { id: 'a-barber', note: 'Barber · lifestyle, workmanship only' },
  { id: 'a-hair', note: 'Hairdresser · lifestyle, workmanship only' },
  { id: 'a-nails', note: 'Nail technician · lifestyle, workmanship only' },
  { id: 'a-makeup', note: 'Makeup artist · lifestyle, workmanship only' },
  { id: 'a-tailor', note: 'Tailor · lifestyle, workmanship only' },
  { id: 'a-massage', note: 'Massage therapist · lifestyle, workmanship only' },
  { id: 'r-ifeoma', note: 'Market representative · Mile 3, Oil Mill, Rumuokoro, Creek Road' },
  { id: 'v-mile3', note: 'Vendor, Mile 3 · wood, tiles, paint, POP, building, welding' },
  { id: 'v-oilmill', note: 'Vendor, Oil Mill · electrical, plumbing, AC, tiles, paint' },
  { id: 'v-rumuokoro', note: 'Vendor, Rumuokoro · glass, aluminium, welding, building, wood, POP' },
  { id: 'v-creekroad', note: 'Vendor, Creek Road · electrical, plumbing, AC, glass, aluminium' },
  { id: 's-sunday', note: 'Allyfe supervisor · inspects Premium jobs' },
  { id: 'allyfe-admin', note: 'Allyfe admin · approvals, disputes, support, people' },
];
