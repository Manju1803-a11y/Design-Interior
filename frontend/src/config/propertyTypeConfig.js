const residentialStyles = [
  ['Contemporary', 'Current materials and open, adaptable spaces'],
  ['Scandinavian', 'Light woods, soft textiles and natural light'],
  ['Industrial', 'Exposed finishes, metal accents and raw textures'],
  ['Japandi', 'A calm blend of Japanese restraint and Scandinavian warmth'],
  ['Classic', 'Symmetrical layouts and elegant decorative detailing'],
  ['Bohemian', 'Layered colour, pattern and collected objects']
];

const commercialStyles = [
  ['Corporate Modern', 'Professional, efficient and technology-ready'],
  ['Industrial', 'Open-ceiling character with durable materials'],
  ['Contemporary', 'Flexible and polished for modern brands'],
  ['Biophilic', 'Natural light, plants and organic materials'],
  ['Professional', 'Consistent, accessible and operationally practical'],
  ['Functional Modern', 'Lean planning with easy maintenance']
];

const hospitalityStyles = [
  ['Boutique Luxury', 'Distinctive, curated and premium'],
  ['Modern Contemporary', 'Clean, welcoming and brand flexible'],
  ['Mediterranean', 'Textured neutrals, arches and natural stone'],
  ['Luxury Resort', 'Relaxed premium finishes and immersive colour'],
  ['Industrial', 'Urban character with durable hospitality finishes']
];

export const PROPERTY_TYPES = [
  ['Apartment', 'RESIDENTIAL'],
  ['Studio Apartment', 'RESIDENTIAL'],
  ['Villa', 'RESIDENTIAL'],
  ['Independent House', 'RESIDENTIAL'],
  ['Duplex House', 'RESIDENTIAL'],
  ['Penthouse', 'RESIDENTIAL'],
  ['Row House', 'RESIDENTIAL'],
  ['Builder Floor', 'RESIDENTIAL'],
  ['Corporate Office', 'COMMERCIAL'],
  ['Retail Showroom', 'RETAIL'],
  ['Shopping Space', 'RETAIL'],
  ['Restaurant', 'RESTAURANT'],
  ['Cafe', 'RESTAURANT'],
  ['Hotel', 'HOSPITALITY'],
  ['Clinic', 'COMMERCIAL'],
  ['Educational Institution', 'COMMERCIAL']
];

export const ROOM_PRESETS = {
  Apartment: ['Living Room', 'Dining Room', 'Kitchen', 'Master Bedroom', 'Bedroom 2', 'Bedroom 3', 'Guest Bedroom', 'Master Bathroom', 'Common Bathroom', 'Balcony', 'Utility Area'],
  'Studio Apartment': ['Combined Living / Sleeping Area', 'Kitchenette', 'Bathroom', 'Wardrobe', 'Storage Area', 'Balcony'],
  Villa: ['Entrance Foyer', 'Living Room', 'Family Living', 'Dining Room', 'Kitchen', 'Utility Room', 'Master Bedroom', 'Additional Bedrooms', 'Guest Bedroom', 'Walk-in Wardrobe', 'Bathrooms', 'Pooja Room', 'Study Room', 'Home Theatre', 'Balcony', 'Terrace', 'Staircase'],
  'Independent House': ['Living Room', 'Family Room', 'Dining Room', 'Kitchen', 'Master Bedroom', 'Additional Bedrooms', 'Guest Room', 'Pooja Room', 'Study', 'Bathrooms', 'Utility Room', 'Balcony', 'Terrace'],
  'Duplex House': ['Ground Floor Living', 'Upper Floor Living', 'Dining', 'Kitchen', 'Bedrooms', 'Walk-in Wardrobe', 'Bathrooms', 'Staircase', 'Family Lounge', 'Study', 'Terrace', 'Balcony'],
  Penthouse: ['Ground Floor Living', 'Upper Floor Living', 'Dining', 'Kitchen', 'Bedrooms', 'Walk-in Wardrobe', 'Bathrooms', 'Staircase', 'Family Lounge', 'Study', 'Terrace', 'Balcony'],
  'Builder Floor': ['Living Room', 'Dining Room', 'Kitchen', 'Bedrooms', 'Bathrooms', 'Balcony', 'Utility Room'],
  'Row House': ['Living Room', 'Dining Room', 'Kitchen', 'Bedrooms', 'Bathrooms', 'Terrace', 'Utility Room'],
  'Corporate Office': ['Reception', 'Waiting Area', 'Director Cabin', 'Manager Cabin', 'Open Workstations', 'Meeting Room', 'Conference Room', 'Board Room', 'Pantry', 'Storage', 'Server Room', 'Restrooms', 'Collaboration Area'],
  'Retail Showroom': ['Entrance', 'Display Area', 'Product Zones', 'Billing Counter', 'Customer Waiting', 'Trial Room', 'Storage', 'Manager Office', 'Back Office'],
  'Shopping Space': ['Entrance', 'Display Area', 'Product Zones', 'Billing Counter', 'Customer Waiting', 'Storage', 'Manager Office', 'Back Office'],
  Restaurant: ['Reception', 'Dining Area', 'Waiting Area', 'Kitchen', 'Food Preparation', 'Wash Area', 'Storage', 'Billing Counter', 'Staff Area', 'Restrooms', 'Outdoor Seating'],
  Cafe: ['Reception', 'Dining Area', 'Waiting Area', 'Kitchen', 'Food Preparation', 'Wash Area', 'Storage', 'Billing Counter', 'Staff Area', 'Restrooms', 'Outdoor Seating'],
  Hotel: ['Reception', 'Lobby', 'Guest Rooms', 'Suites', 'Corridors', 'Restaurant', 'Lounge', 'Kitchen', 'Housekeeping', 'Service Areas', 'Conference Facilities', 'Recreation Areas'],
  Clinic: ['Reception', 'Waiting Area', 'Consultation Room', 'Examination Room', 'Treatment Room', 'Pharmacy', 'Medical Storage', 'Staff Room', 'Restrooms'],
  'Educational Institution': ['Reception', 'Classrooms', 'Staff Room', 'Library', 'Laboratory', 'Administration', 'Corridors', 'Restrooms', 'Cafeteria']
};

export function getPropertyCategory(propertyType) {
  return PROPERTY_TYPES.find(([type]) => type === propertyType)?.[1] || 'RESIDENTIAL';
}

export function getDesignStyles(propertyType) {
  const category = getPropertyCategory(propertyType);
  if (category === 'HOSPITALITY') return hospitalityStyles.map(([name, description]) => ({ name, description }));
  if (category === 'RESIDENTIAL') return residentialStyles.map(([name, description]) => ({ name, description }));
  return commercialStyles.map(([name, description]) => ({ name, description }));
}

export function getInteriorScope(propertyType) {
  const category = getPropertyCategory(propertyType);
  const scope = {
    RESIDENTIAL: ['Complete Home Interior', 'Modular Kitchen', 'Wardrobe', 'TV Unit', 'False Ceiling', 'Electrical', 'Lighting', 'Wall Panelling', 'Flooring', 'Painting', 'Bathroom Interior', 'Furniture', 'Curtains and Blinds', 'Decorative Elements'],
    COMMERCIAL: ['Reception Design', 'Workspace Planning', 'Workstations', 'Cabin Design', 'Conference Room', 'Flooring', 'False Ceiling', 'Lighting', 'Electrical', 'HVAC coordination', 'Branding', 'Furniture', 'Storage', 'Pantry'],
    RETAIL: ['Display Systems', 'Product Shelving', 'Customer Flow', 'Billing Counter', 'Lighting', 'Branding', 'Flooring', 'Ceiling', 'Storage'],
    RESTAURANT: ['Dining Interiors', 'Kitchen Planning', 'Counter Design', 'Lighting', 'Furniture', 'Flooring', 'False Ceiling', 'Decorative Elements', 'Branding'],
    HOSPITALITY: ['Lobby and Reception', 'Guest Room Design', 'Suite Design', 'Restaurant Interior', 'Corridor Design', 'Lighting', 'Furniture', 'Flooring', 'Branding', 'Housekeeping Areas']
  };
  return (scope[category] || scope.RESIDENTIAL).map((name) => ({ name, selected: false, quantity: 1, room: '', notes: '', specialRequirements: '' }));
}

export const BUDGET_CATEGORIES = ['Material budget', 'Labour budget', 'Furniture budget', 'Lighting budget', 'Decoration budget'];
export const TIMELINE_STAGES = ['Site Measurement', 'Concept Design', '2D Design', '3D Visualization', 'Design Approval', 'Material Finalization', 'Manufacturing', 'Procurement', 'Installation', 'Handover'];
