-- System categories (user_id null). Shared by everyone, read only.
INSERT INTO "categories" ("id", "user_id", "code", "name_en", "name_km", "type", "icon", "sort_order") VALUES
  ('00000000-0000-4000-8000-000000000001', NULL, 'food', 'Food', 'អាហារ', 'expense', 'utensils', 1),
  ('00000000-0000-4000-8000-000000000002', NULL, 'transport', 'Transport', 'ធ្វើដំណើរ', 'expense', 'car', 2),
  ('00000000-0000-4000-8000-000000000003', NULL, 'home', 'Home', 'ផ្ទះ', 'expense', 'house', 3),
  ('00000000-0000-4000-8000-000000000004', NULL, 'shopping', 'Shopping', 'ទិញទំនិញ', 'expense', 'shopping-bag', 4),
  ('00000000-0000-4000-8000-000000000005', NULL, 'phone', 'Phone', 'ទូរស័ព្ទ', 'expense', 'smartphone', 5),
  ('00000000-0000-4000-8000-000000000006', NULL, 'health', 'Health', 'សុខភាព', 'expense', 'heart', 6),
  ('00000000-0000-4000-8000-000000000007', NULL, 'study', 'Study', 'ការសិក្សា', 'expense', 'book-open', 7),
  ('00000000-0000-4000-8000-000000000008', NULL, 'other_expense', 'Other', 'ផ្សេងៗ', 'expense', 'ellipsis', 99),
  ('00000000-0000-4000-8000-000000000011', NULL, 'salary', 'Salary', 'ប្រាក់ខែ', 'income', 'banknote', 1),
  ('00000000-0000-4000-8000-000000000012', NULL, 'work', 'Work', 'ការងារ', 'income', 'briefcase', 2),
  ('00000000-0000-4000-8000-000000000013', NULL, 'sales', 'Sales', 'ការលក់', 'income', 'store', 3),
  ('00000000-0000-4000-8000-000000000014', NULL, 'gift', 'Gift', 'អំណោយ', 'income', 'gift', 4),
  ('00000000-0000-4000-8000-000000000015', NULL, 'other_income', 'Other', 'ផ្សេងៗ', 'income', 'ellipsis', 99)
ON CONFLICT DO NOTHING;
