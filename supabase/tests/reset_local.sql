-- לסביבת הבדיקות המקומית בלבד! מוחק את כל הנתונים והמשתמשים וטוען מחדש את הדמו.
delete from public.circles;
delete from auth.users;
\i supabase/02_demo.sql
