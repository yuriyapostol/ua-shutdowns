'use strict';

// Read-only comparisons for edit confirmation and the current page indicator.
// These comparisons never choose website suggestions or change saved addresses.
const AddressIdentity = (() => {
  const normalize = value => value.normalize('NFC').toLocaleLowerCase('uk')
    .replace(/[’'`ʼ]/g, "'").trim().replace(/\s+/g, ' ');
  const streetTypes = {
    street: ['вулиця', 'вул.', 'вул'], lane: ['провулок', 'пров.', 'пров', 'пров-к'],
    avenue: ['проспект', 'просп.', 'просп', 'пр-т'], boulevard: ['бульвар', 'бульв.', 'бульв', 'бул.', 'бул', 'б-р'],
    square: ['площа', 'пл.', 'пл'], maidan: ['майдан', 'майд.', 'майд'], descent: ['узвіз', 'узв.', 'узв'],
    slope: ['спуск'], embankment: ['набережна', 'наб.', 'наб'], highway: ['шосе', 'ш.', 'ш'],
    passage: ['проїзд', 'пр-д'], road: ['дорога'], alley: ['алея'], deadEnd: ['тупик', 'туп.', 'туп'],
    entrance: ["в'їзд"], approach: ['заїзд'], quarter: ['квартал', 'кварт.', 'кв-л'],
    neighborhood: ['мікрорайон', 'мкр.', 'мкр', 'мкр-н'], estate: ['житловий масив', 'масив'],
    tract: ['урочище'], route: ['тракт'], line: ['лінія', 'лін.'], clearing: ['просіка'],
    rise: ['підйом'], crossing: ['переїзд'], ring: ['кільце']
  };
  const settlementTypes = {
    city: ['місто', 'м.', 'м'], village: ['село', 'с.', 'с'], settlement: ['селище', 'с-ще'],
    urbanSettlement: ['селище міського типу', 'смт.', 'смт'],
    hamlet: ['хутір', 'хут.', 'х.'], smallTown: ['містечко', 'м-ко'], stanitsa: ['станиця', 'ст-ця']
  };
  const aliases = types => Object.entries(types).flatMap(([type, names]) => names.map(name => ({ type, name })))
    .sort((a, b) => b.name.length - a.name.length);
  const streetAliases = aliases(streetTypes);
  const settlementAliases = aliases(settlementTypes);
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function parse(value, types) {
    value = normalize(value);
    for (const { type, name } of types) {
      // A dotted abbreviation may directly precede its name: вул.Миру.
      const prefix = new RegExp('^' + escape(name) + (name.endsWith('.') ? '[\\s,]*' : '[\\s,]+'), 'u');
      const suffix = new RegExp('[\\s,]+' + escape(name) + '$', 'u');
      if (prefix.test(value)) return { type, name: value.replace(prefix, '').trim() };
      if (suffix.test(value)) return { type, name: value.replace(suffix, '').trim() };
    }
    return { type: null, name: value };
  }
  function sameName(before, after, types) {
    const left = parse(before, types), right = parse(after, types);
    return left.name === right.name && (!left.type || !right.type || left.type === right.type);
  }
  function requiresConfirmation(before, after) {
    // Spaces and letter case are formatting. Every other building character counts:
    // 17А / 17Б, 17/1 / 171 and 17-1 / 17/1 must never be treated as equivalent.
    const house = value => value.normalize('NFC').toLocaleLowerCase('uk').replace(/\s+/g, '');
    return before.region !== after.region || house(before.house) !== house(after.house) ||
      !sameName(before.city, after.city, settlementAliases) || !sameName(before.street, after.street, streetAliases);
  }
  function matchesPage(address, page) {
    if (!address || !page || ['region', 'city', 'street', 'house'].some(key =>
      typeof page[key] !== 'string' || !page[key].trim())) return false;
    const house = value => value.normalize('NFKC').toLocaleLowerCase('uk').replace(/\s+/g, '')
      .replace(/[abcehikmoptx]/g, letter => ({ a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', i: 'і',
        k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х' })[letter]);
    return address.region === page.region && house(address.house) === house(page.house) &&
      sameName(address.city, page.city, settlementAliases) && sameName(address.street, page.street, streetAliases);
  }
  function matchesView(address, page, scope = 'address', queue = '') {
    if (!address || !page || address.region !== page.region) return false;
    if (scope === 'region') return true;
    if (typeof page.city !== 'string' || !page.city.trim() || !sameName(address.city, page.city, settlementAliases)) return false;
    if (scope === 'city') return true;
    if (scope === 'queue') {
      const groups = value => [...new Set(value.split(',').map(group => group.trim()).filter(Boolean))].sort().join(',');
      return typeof queue === 'string' && !!groups(queue) && typeof page.queue === 'string' && groups(page.queue) === groups(queue);
    }
    return scope === 'address' && matchesPage(address, page);
  }
  return Object.freeze({ requiresConfirmation, matchesPage, matchesView });
})();
