export interface AttributeFieldSchema {
  key: string;
  label: string;
  labelHi: string;
  type: 'select' | 'number' | 'text';
  options?: string[];
  required?: boolean;
  filterable?: boolean;
  unit?: string;
  placeholder?: string;
  min?: number;
  max?: number;
}

export interface CategoryDefinition {
  id: string;
  name: string;
  nameHi: string;
  slug: string;
  icon: string;
  description: string;
  sortOrder: number;
  subcategories: string[];
  attributeSchema: AttributeFieldSchema[];
}

export const DEFAULT_CATEGORIES: CategoryDefinition[] = [
  {
    id: 'cat-cars-bikes',
    name: 'Cars & Bikes',
    nameHi: 'कारें और बाइक',
    slug: 'cars-bikes',
    icon: 'car-sport-outline',
    description: 'Pre-owned cars, motorcycles, scooters, and EV two-wheelers across India',
    sortOrder: 1,
    subcategories: ['Cars', 'Motorcycles', 'Scooters', 'Electric Two-Wheelers', 'Commercial Vehicles'],
    attributeSchema: [
      {
        key: 'brand',
        label: 'Brand',
        labelHi: 'ब्रांड',
        type: 'select',
        options: ['Maruti Suzuki', 'Hyundai', 'Tata', 'Mahindra', 'Honda', 'Royal Enfield', 'Bajaj', 'TVS', 'Yamaha', 'Ola Electric', 'Ather', 'Toyota', 'Kia', 'Other'],
        required: true,
        filterable: true,
      },
      { key: 'model', label: 'Model', labelHi: 'मॉडल', type: 'text', required: true, placeholder: 'e.g., Swift VXi, Classic 350' },
      { key: 'year', label: 'Year', labelHi: 'वर्ष', type: 'number', required: true, filterable: true, min: 1995, max: 2027, placeholder: 'e.g., 2022' },
      { key: 'fuelType', label: 'Fuel Type', labelHi: 'ईंधन', type: 'select', options: ['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid'], required: true, filterable: true },
      { key: 'kmDriven', label: 'KM Driven', labelHi: 'चला हुआ किमी', type: 'number', required: true, unit: 'km', min: 0, max: 500000, placeholder: 'e.g., 24000' },
      { key: 'owners', label: 'No. of Owners', labelHi: 'मालिक', type: 'select', options: ['1st Owner', '2nd Owner', '3rd Owner', '4th+ Owner'], required: true },
      { key: 'condition', label: 'Condition', labelHi: 'स्थिति', type: 'select', options: ['Like New', 'Good', 'Fair'], required: true, filterable: true },
    ],
  },
  {
    id: 'cat-mobiles-tablets',
    name: 'Mobiles & Tablets',
    nameHi: 'मोबाइल और टैबलेट',
    slug: 'mobiles-tablets',
    icon: 'phone-portrait-outline',
    description: 'Smartphones, iPhones, tablets, smartwatches, and mobile accessories',
    sortOrder: 2,
    subcategories: ['Smartphones', 'Tablets', 'Smartwatches', 'Accessories'],
    attributeSchema: [
      { key: 'brand', label: 'Brand', labelHi: 'ब्रांड', type: 'select', options: ['Apple', 'Samsung', 'OnePlus', 'Xiaomi', 'Realme', 'Vivo', 'Oppo', 'Google', 'Nothing', 'Motorola', 'Other'], required: true, filterable: true },
      { key: 'model', label: 'Model', labelHi: 'मॉडल', type: 'text', required: true, placeholder: 'e.g., iPhone 15, Galaxy S24' },
      { key: 'storage', label: 'Storage', labelHi: 'स्टोरेज', type: 'select', options: ['64 GB', '128 GB', '256 GB', '512 GB', '1 TB'], required: true, filterable: true },
      { key: 'ram', label: 'RAM', labelHi: 'रैम', type: 'select', options: ['4 GB', '6 GB', '8 GB', '12 GB', '16 GB'], required: false },
      { key: 'warranty', label: 'Bill & Warranty', labelHi: 'बिल और वारंटी', type: 'select', options: ['Under Brand Warranty', 'Original Box & Bill', 'No Bill'], required: true },
      { key: 'condition', label: 'Condition', labelHi: 'स्थिति', type: 'select', options: ['Brand New', 'Like New', 'Good', 'Fair'], required: true, filterable: true },
    ],
  },
  {
    id: 'cat-electronics',
    name: 'Electronics & Appliances',
    nameHi: 'इलेक्ट्रॉनिक्स और उपकरण',
    slug: 'electronics-appliances',
    icon: 'laptop-outline',
    description: 'Laptops, TVs, cameras, gaming consoles, ACs, refrigerators, and washing machines',
    sortOrder: 3,
    subcategories: ['Laptops & PCs', 'TVs & Audio', 'Cameras & Lenses', 'Gaming Consoles', 'Home Appliances'],
    attributeSchema: [
      { key: 'brand', label: 'Brand', labelHi: 'ब्रांड', type: 'text', required: true, placeholder: 'e.g., Apple, Dell, Sony, LG' },
      { key: 'age', label: 'Usage Age', labelHi: 'कितना पुराना', type: 'select', options: ['Under 6 Months', '6-12 Months', '1-2 Years', '2+ Years'], required: true },
      { key: 'warranty', label: 'Warranty', labelHi: 'वारंटी', type: 'select', options: ['Active Warranty', 'Expired', 'Not Available'], required: true },
      { key: 'condition', label: 'Condition', labelHi: 'स्थिति', type: 'select', options: ['Brand New', 'Like New', 'Good', 'Fair'], required: true, filterable: true },
    ],
  },
  {
    id: 'cat-property',
    name: 'Property & Rentals',
    nameHi: 'प्रॉपर्टी और किराया',
    slug: 'property-rentals',
    icon: 'home-outline',
    description: 'Flats, houses, PG accommodations, plots, and commercial shops',
    sortOrder: 4,
    subcategories: ['For Rent: Houses & Flats', 'For Sale: Houses & Flats', 'PG & Hostels', 'Shops & Offices', 'Land & Plots'],
    attributeSchema: [
      { key: 'bhk', label: 'BHK', labelHi: 'बीएचके', type: 'select', options: ['1 RK', '1 BHK', '2 BHK', '3 BHK', '4+ BHK', 'Commercial / Plot'], required: true, filterable: true },
      { key: 'furnishing', label: 'Furnishing', labelHi: 'फर्निशिंग', type: 'select', options: ['Furnished', 'Semi-Furnished', 'Unfurnished'], required: true, filterable: true },
      { key: 'areaSqft', label: 'Built-up Area', labelHi: 'क्षेत्रफल', type: 'number', required: true, unit: 'sq.ft', min: 50, max: 100000, placeholder: 'e.g., 1150' },
      { key: 'listedBy', label: 'Listed By', labelHi: 'द्वारा सूचीबद्ध', type: 'select', options: ['Owner', 'Builder', 'Dealer'], required: true },
    ],
  },
  {
    id: 'cat-furniture',
    name: 'Furniture & Home',
    nameHi: 'फर्नीचर और घर',
    slug: 'furniture-home',
    icon: 'bed-outline',
    description: 'Sofas, beds, study tables, wardrobes, and home decor',
    sortOrder: 5,
    subcategories: ['Sofa & Dining', 'Beds & Wardrobes', 'Office Furniture', 'Home Decor', 'Kitchen & Dining'],
    attributeSchema: [
      { key: 'material', label: 'Material', labelHi: 'सामग्री', type: 'select', options: ['Solid Sheesham / Teak', 'Engineered Wood', 'Metal', 'Fabric / Leather', 'Plastic'], required: true },
      { key: 'condition', label: 'Condition', labelHi: 'स्थिति', type: 'select', options: ['Brand New', 'Like New', 'Good', 'Fair'], required: true, filterable: true },
    ],
  },
  {
    id: 'cat-fashion-sports',
    name: 'Fashion, Books & Sports',
    nameHi: 'फैशन, किताबें और खेल',
    slug: 'fashion-books-sports',
    icon: 'bicycle-outline',
    description: 'Bicycles, gym equipment, musical instruments, exam books, and apparel',
    sortOrder: 6,
    subcategories: ['Bicycles', 'Gym & Fitness', 'Musical Instruments', 'Books & Study Material', 'Watches & Fashion'],
    attributeSchema: [
      { key: 'brand', label: 'Brand / Author', labelHi: 'ब्रांड', type: 'text', required: false, placeholder: 'e.g., Firefox, Decathlon, Yamaha' },
      { key: 'condition', label: 'Condition', labelHi: 'स्थिति', type: 'select', options: ['Brand New', 'Like New', 'Good', 'Fair'], required: true, filterable: true },
    ],
  },
];
