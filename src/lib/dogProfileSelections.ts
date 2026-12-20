export const DOG_BREEDS = [
  'Affenpinscher', 'Afghan Hound', 'Airedale Terrier', 'Akita', 'Alaskan Malamute',
  'American Bulldog', 'American Eskimo Dog', 'American Foxhound', 'American Pit Bull Terrier',
  'American Staffordshire Terrier', 'American Water Spaniel', 'Anatolian Shepherd Dog',
  'Australian Cattle Dog', 'Australian Shepherd', 'Australian Terrier', 'Basenji', 'Basset Hound',
  'Beagle', 'Bearded Collie', 'Beauceron', 'Bedlington Terrier', 'Belgian Malinois',
  'Belgian Sheepdog', 'Belgian Tervuren', 'Bernese Mountain Dog', 'Bichon Frise', 'Black and Tan Coonhound',
  'Black Russian Terrier', 'Bloodhound', 'Bluetick Coonhound', 'Boerboel', 'Border Collie',
  'Border Terrier', 'Borzoi', 'Boston Terrier', 'Bouvier des Flandres', 'Boxer', 'Boykin Spaniel',
  'Briard', 'Brittany', 'Brussels Griffon', 'Bull Terrier', 'Bulldog', 'Bullmastiff',
  'Cairn Terrier', 'Cane Corso', 'Cardigan Welsh Corgi', 'Cavalier King Charles Spaniel',
  'Chesapeake Bay Retriever', 'Chihuahua', 'Chinese Crested', 'Chow Chow', 'Clumber Spaniel',
  'Cockapoo', 'Cocker Spaniel', 'Corgi', 'Coton de Tulear', 'Dachshund', 'Dalmatian',
  'Doberman Pinscher', 'Dogo Argentino', 'Dogue de Bordeaux', 'English Cocker Spaniel',
  'English Foxhound', 'English Setter', 'English Springer Spaniel', 'English Toy Spaniel',
  'Field Spaniel', 'Finnish Spitz', 'Flat-Coated Retriever', 'French Bulldog', 'German Pinscher',
  'German Shepherd', 'German Shorthaired Pointer', 'German Wirehaired Pointer', 'Giant Schnauzer',
  'Glen of Imaal Terrier', 'Goldendoodle', 'Golden Retriever', 'Gordon Setter', 'Great Dane',
  'Great Pyrenees', 'Greater Swiss Mountain Dog', 'Greyhound', 'Harrier', 'Havanese',
  'Ibizan Hound', 'Irish Setter', 'Irish Terrier', 'Irish Water Spaniel', 'Irish Wolfhound',
  'Italian Greyhound', 'Jack Russell Terrier', 'Japanese Chin', 'Keeshond', 'Kerry Blue Terrier',
  'Komondor', 'Kuvasz', 'Labradoodle', 'Labrador Retriever', 'Lakeland Terrier', 'Leonberger',
  'Lhasa Apso', 'Lowchen', 'Maltese', 'Mastiff', 'Miniature American Shepherd', 'Miniature Bull Terrier',
  'Miniature Pinscher', 'Miniature Schnauzer', 'Mountain Cur', 'Neapolitan Mastiff',
  'Newfoundland', 'Norfolk Terrier', 'Norwegian Elkhound', 'Norwich Terrier', 'Nova Scotia Duck Tolling Retriever',
  'Old English Sheepdog', 'Papillon', 'Pekingese', 'Pembroke Welsh Corgi', 'Petit Basset Griffon Vendeen',
  'Pharaoh Hound', 'Plott', 'Pointer', 'Pomeranian', 'Poodle', 'Portuguese Water Dog', 'Pug',
  'Puli', 'Rat Terrier', 'Redbone Coonhound', 'Rhodesian Ridgeback', 'Rottweiler',
  'Saint Bernard', 'Saluki', 'Samoyed', 'Schipperke', 'Scottish Deerhound', 'Scottish Terrier',
  'Shetland Sheepdog', 'Shiba Inu', 'Shih Tzu', 'Siberian Husky', 'Silky Terrier', 'Skye Terrier',
  'Soft Coated Wheaten Terrier', 'Staffordshire Bull Terrier', 'Standard Schnauzer', 'Tibetan Mastiff',
  'Tibetan Spaniel', 'Tibetan Terrier', 'Treeing Walker Coonhound', 'Vizsla', 'Weimaraner',
  'Welsh Springer Spaniel', 'Welsh Terrier', 'West Highland White Terrier', 'Whippet',
  'Wire Fox Terrier', 'Xoloitzcuintli', 'Yorkshire Terrier'
] as const;

export const MAX_BREEDS = 5;
export const MAX_AGE_YEARS = 40;

function text(value: FormDataEntryValue | null) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

export function ageParts(birthDate: Date, today = new Date()) {
  let months = (today.getUTCFullYear() - birthDate.getUTCFullYear()) * 12
    + today.getUTCMonth() - birthDate.getUTCMonth();
  const lastDay = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate();
  if (today.getUTCDate() < Math.min(birthDate.getUTCDate(), lastDay)) months -= 1;
  months = Math.max(0, months);
  return { years: Math.floor(months / 12), months: months % 12 };
}

function dateFromAge(years: number, months: number, today: Date) {
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - years * 12 - months, 1, 12));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(today.getUTCDate(), lastDay));
  return first;
}

function parseDate(value: string, today: Date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + 'T12:00:00.000Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    || value > today.toISOString().slice(0, 10)) return null;
  return date;
}

export function parseDogSelections(form: FormData, today = new Date()) {
  const entries = form.has('breedSelection')
    ? form.getAll('breeds').map(text).filter(Boolean)
    : [text(form.get('breed'))].filter(Boolean);
  const breeds = entries.filter((breed, index) => entries.findIndex(item => item.toLowerCase() === breed.toLowerCase()) === index);
  if (entries.length > MAX_BREEDS || breeds.some(breed => breed.length > 120 || /[\u0000-\u001f\u007f]/.test(breed))) {
    return { ok: false, field: 'breed' } as const;
  }
  const gender = text(form.get('gender'));
  if (gender.length > 40 || /[\u0000-\u001f\u007f]/.test(gender)) return { ok: false, field: 'gender' } as const;

  const mode = text(form.get('ageMode'));
  let birthDate: Date | null = null;
  let birthDateEstimated = false;
  if (mode === 'estimated') {
    const yearsRaw = text(form.get('ageYears'));
    const monthsRaw = text(form.get('ageMonths'));
    if ((yearsRaw && !/^\d{1,2}$/.test(yearsRaw)) || (monthsRaw && !/^\d{1,2}$/.test(monthsRaw))) {
      return { ok: false, field: 'birthDate' } as const;
    }
    const years = Number(yearsRaw);
    const months = Number(monthsRaw);
    if (years > MAX_AGE_YEARS || months > 11) return { ok: false, field: 'birthDate' } as const;
    if (yearsRaw || monthsRaw) {
      birthDate = dateFromAge(years, months, today);
      birthDateEstimated = true;
    }
  } else if (mode === 'exact' || mode === 'preserve' || !mode) {
    const raw = text(form.get('birthDate'));
    if (raw) {
      birthDate = parseDate(raw, today);
      if (!birthDate) return { ok: false, field: 'birthDate' } as const;
      birthDateEstimated = mode === 'preserve' && form.get('birthDateEstimated') === 'true';
    }
  } else if (mode !== 'unknown') {
    return { ok: false, field: 'birthDate' } as const;
  }
  return {
    ok: true,
    data: { breeds, breed: breeds.join(' / ') || null, gender: gender || null, birthDate, birthDateEstimated }
  } as const;
}
