-- BechDe Category Seed (6 core OLX India categories with bilingual labels & dynamic schemas)
INSERT INTO public.categories (name, name_hi, slug, icon, description, sort_order, subcategories, attribute_schema)
VALUES
  (
    'Cars & Bikes',
    'कारें और बाइक',
    'cars-bikes',
    'car-sport-outline',
    'Pre-owned cars, motorcycles, scooters, and EV two-wheelers across India',
    1,
    '["Cars", "Motorcycles", "Scooters", "Electric Two-Wheelers", "Commercial Vehicles"]'::jsonb,
    '[
      {"key":"brand","label":"Brand","labelHi":"ब्रांड","type":"select","options":["Maruti Suzuki","Hyundai","Tata","Mahindra","Honda","Royal Enfield","Bajaj","TVS","Yamaha","Ola Electric","Ather","Toyota","Kia","Other"],"required":true,"filterable":true},
      {"key":"model","label":"Model","labelHi":"मॉडल","type":"text","required":true,"placeholder":"e.g., Swift VXi, Classic 350"},
      {"key":"year","label":"Year","labelHi":"वर्ष","type":"number","required":true,"filterable":true,"min":1995,"max":2027,"placeholder":"e.g., 2022"},
      {"key":"fuelType","label":"Fuel Type","labelHi":"ईंधन","type":"select","options":["Petrol","Diesel","CNG","Electric","Hybrid"],"required":true,"filterable":true},
      {"key":"kmDriven","label":"KM Driven","labelHi":"चला हुआ किमी","type":"number","required":true,"unit":"km","min":0,"max":500000,"placeholder":"e.g., 24000"},
      {"key":"owners","label":"No. of Owners","labelHi":"मालिक","type":"select","options":["1st Owner","2nd Owner","3rd Owner","4th+ Owner"],"required":true},
      {"key":"condition","label":"Condition","labelHi":"स्थिति","type":"select","options":["Like New","Good","Fair"],"required":true,"filterable":true}
    ]'::jsonb
  ),
  (
    'Mobiles & Tablets',
    'मोबाइल और टैबलेट',
    'mobiles-tablets',
    'phone-portrait-outline',
    'Smartphones, iPhones, tablets, smartwatches, and mobile accessories',
    2,
    '["Smartphones", "Tablets", "Smartwatches", "Accessories"]'::jsonb,
    '[
      {"key":"brand","label":"Brand","labelHi":"ब्रांड","type":"select","options":["Apple","Samsung","OnePlus","Xiaomi","Realme","Vivo","Oppo","Google","Nothing","Motorola","Other"],"required":true,"filterable":true},
      {"key":"model","label":"Model","labelHi":"मॉडल","type":"text","required":true,"placeholder":"e.g., iPhone 15, Galaxy S24"},
      {"key":"storage","label":"Storage","labelHi":"स्टोरेज","type":"select","options":["64 GB","128 GB","256 GB","512 GB","1 TB"],"required":true,"filterable":true},
      {"key":"ram","label":"RAM","labelHi":"रैम","type":"select","options":["4 GB","6 GB","8 GB","12 GB","16 GB"],"required":false},
      {"key":"warranty","label":"Bill & Warranty","labelHi":"बिल और वारंटी","type":"select","options":["Under Brand Warranty","Original Box & Bill","No Bill"],"required":true},
      {"key":"condition","label":"Condition","labelHi":"स्थिति","type":"select","options":["Brand New","Like New","Good","Fair"],"required":true,"filterable":true}
    ]'::jsonb
  ),
  (
    'Electronics & Appliances',
    'इलेक्ट्रॉनिक्स और उपकरण',
    'electronics-appliances',
    'laptop-outline',
    'Laptops, TVs, cameras, gaming consoles, ACs, refrigerators, and washing machines',
    3,
    '["Laptops & PCs", "TVs & Audio", "Cameras & Lenses", "Gaming Consoles", "Home Appliances"]'::jsonb,
    '[
      {"key":"brand","label":"Brand","labelHi":"ब्रांड","type":"text","required":true,"placeholder":"e.g., Apple, Dell, Sony, LG"},
      {"key":"age","label":"Usage Age","labelHi":"कितना पुराना","type":"select","options":["Under 6 Months","6-12 Months","1-2 Years","2+ Years"],"required":true},
      {"key":"warranty","label":"Warranty","labelHi":"वारंटी","type":"select","options":["Active Warranty","Expired","Not Available"],"required":true},
      {"key":"condition","label":"Condition","labelHi":"स्थिति","type":"select","options":["Brand New","Like New","Good","Fair"],"required":true,"filterable":true}
    ]'::jsonb
  ),
  (
    'Property & Rentals',
    'प्रॉपर्टी और किराया',
    'property-rentals',
    'home-outline',
    'Flats, houses, PG accommodations, plots, and commercial shops',
    4,
    '["For Rent: Houses & Flats", "For Sale: Houses & Flats", "PG & Hostels", "Shops & Offices", "Land & Plots"]'::jsonb,
    '[
      {"key":"bhk","label":"BHK","labelHi":"बीएचके","type":"select","options":["1 RK","1 BHK","2 BHK","3 BHK","4+ BHK","Commercial / Plot"],"required":true,"filterable":true},
      {"key":"furnishing","label":"Furnishing","labelHi":"फर्निशिंग","type":"select","options":["Furnished","Semi-Furnished","Unfurnished"],"required":true,"filterable":true},
      {"key":"areaSqft","label":"Built-up Area","labelHi":"क्षेत्रफल","type":"number","required":true,"unit":"sq.ft","min":50,"max":100000,"placeholder":"e.g., 1150"},
      {"key":"listedBy","label":"Listed By","labelHi":"द्वारा सूचीबद्ध","type":"select","options":["Owner","Builder","Dealer"],"required":true}
    ]'::jsonb
  ),
  (
    'Furniture & Home',
    'फर्नीचर और घर',
    'furniture-home',
    'bed-outline',
    'Sofas, beds, study tables, wardrobes, and home decor',
    5,
    '["Sofa & Dining", "Beds & Wardrobes", "Office Furniture", "Home Decor", "Kitchen & Dining"]'::jsonb,
    '[
      {"key":"material","label":"Material","labelHi":"सामग्री","type":"select","options":["Solid Sheesham / Teak","Engineered Wood","Metal","Fabric / Leather","Plastic"],"required":true},
      {"key":"condition","label":"Condition","labelHi":"स्थिति","type":"select","options":["Brand New","Like New","Good","Fair"],"required":true,"filterable":true}
    ]'::jsonb
  ),
  (
    'Fashion, Books & Sports',
    'फैशन, किताबें और खेल',
    'fashion-books-sports',
    'bicycle-outline',
    'Bicycles, gym equipment, musical instruments, exam books, and apparel',
    6,
    '["Bicycles", "Gym & Fitness", "Musical Instruments", "Books & Study Material", "Watches & Fashion"]'::jsonb,
    '[
      {"key":"brand","label":"Brand / Author","labelHi":"ब्रांड","type":"text","required":false,"placeholder":"e.g., Firefox, Decathlon, Yamaha"},
      {"key":"condition","label":"Condition","labelHi":"स्थिति","type":"select","options":["Brand New","Like New","Good","Fair"],"required":true,"filterable":true}
    ]'::jsonb
  )
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  name_hi = EXCLUDED.name_hi,
  icon = EXCLUDED.icon,
  description = EXCLUDED.description,
  sort_order = EXCLUDED.sort_order,
  subcategories = EXCLUDED.subcategories,
  attribute_schema = EXCLUDED.attribute_schema;
