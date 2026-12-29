# MoneyFlow — Personal Finance Manager Web App

เว็บแอปพลิเคชันจัดการรายรับ–รายจ่ายส่วนตัวสไตล์ **Modern Minimal Professional** ออกแบบแบบ **Mobile-First** รองรับ iPhone, Android, Tablet และ Desktop พร้อมรองรับการติดตั้งเป็น **PWA**

## ฟีเจอร์หลักครบทั้ง 9 เมนู

1. **Dashboard**: ยอดเงินคงเหลือรวม, รายรับ/รายจ่ายเดือนนี้, เงินออม, กราฟเปรียบเทียบ 6 เดือน (Recharts), กราฟวงกลมสัดส่วนค่าใช้จ่าย, สรุปตามหมวดหมู่, เปรียบเทียบกับเดือนก่อน และรายการล่าสุด
2. **รายการธุรกรรม**: ค้นหา กรองตามวันที่/ประเภท/หมวดหมู่/บัญชี แก้ไข ลบ และดูรูปใบเสร็จ
3. **เพิ่มรายรับ / รายจ่าย / โอนเงิน**: คำนวณยอดบัญชีอัตโนมัติ, การโอนเงินไม่ถูกนับเป็นรายรับหรือรายจ่าย, แนบรูปใบเสร็จ, ป้องกันการบันทึกรายการซ้ำด้วย Idempotency Key
4. **บัญชีของฉัน**: รองรับเงินสด, บัญชีธนาคาร, E-Wallet และบัญชีเงินออม พร้อมยอดรวม
5. **หมวดหมู่**: หมวดหมู่ภาษาไทยมาตรฐาน (รายรับ 5 หมวด, รายจ่าย 10 หมวด) พร้อมเพิ่ม/แก้ไข/ลบได้
6. **รายงาน**: รายวัน, รายสัปดาห์, รายเดือน, รายปี พร้อมกราฟแนวโน้มและ **Export Excel (.xlsx) / CSV / PDF**
7. **งบประมาณ**: ตั้งงบประมาณรายเดือนรวมและแยกหมวดหมู่ พร้อมแจ้งเตือนเมื่อใกล้เต็มหรือเกินงบ
8. **เงินออม**: สร้างเป้าหมายการออม ติดตามเปอร์เซ็นต์ความสำเร็จ บันทึกฝาก/ถอน และประวัติการออม
9. **ตั้งค่า**: แก้ไขโปรไฟล์, Dark Mode, สำรองข้อมูล JSON, Export Excel/CSV และคู่มือติดตั้ง PWA

## วิธีรันใช้งานทันที (Local SQLite)

```bash
bun install # หรือ npm install
npm run build
npm start
```

เปิดใช้งานได้ที่ `http://localhost:3000` (หากไม่ได้ตั้งค่าตัวแปร Supabase ระบบจะสร้างฐานข้อมูล SQLite จริงที่ `./data/finance.db` อัตโนมัติ)

## การเชื่อมต่อ Supabase PostgreSQL & Deploy ขึ้น Vercel

1. สร้างโปรเจกต์ใหม่ที่ [Supabase](https://supabase.com)
2. เปิด **SQL Editor** แล้วคัดลอกคำสั่งทั้งหมดจากไฟล์ `supabase/schema.sql` ไปรัน (สร้างทั้ง 7 ตาราง `users`, `accounts`, `categories`, `transactions`, `budgets`, `savings_goals`, `savings_transactions` พร้อม Trigger คำนวณยอดอัตโนมัติ และ Row Level Security ทุกตาราง)
3. ตั้งค่า Environment Variables ใน `.env.local` หรือบน **Vercel Project Settings**:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```
4. Push โค้ดขึ้น GitHub แล้ว Import เข้า [Vercel](https://vercel.com) เพื่อ Deploy อัตโนมัติ
