# GEMBA — Tədbir Qeydiyyat Sistemi API

Tədbir yaratmaq, insanları ona qeydiyyatdan keçirmək və kimin qeydiyyatda
olduğunu geri oxumaq üçün REST API. Bu tapşırığın asan yarısı CRUD-dur —
əsl işi tələb edən yarısı isə iki sorğunun eyni tədbirin son boş yerinə
eyni anda düşdüyü an baş verənlərdir, buna görə də dizayn səyinin çoxu ora
gedib.

🌐 **[English README → README.md](README.md)**

**Texnologiyalar:** Node.js 20 · TypeScript · Express 5 · PostgreSQL · Knex.js · Zod · Jest/Supertest · Swagger/OpenAPI

Oxumazdan əvvəl bilməyə dəyər bir neçə şey var. Hər endpoint həm
`/api/v1/events…`, həm də tapşırığın özünün istifadə etdiyi sadə
`/events…` yolunda işləyir (`POST /events`, `GET /events/{id}`,
`POST /events/{id}/registrations`) — hansını sınayırsınızsa, onu işlədin.
Qeydiyyat susmaya görə sintaksisi düzgün olan istənilən e-poçtu qəbul
edir; icazə siyahısı var, amma `ENFORCE_EMAIL_ALLOWLIST=true` yazmasanız
söndürülü qalır, ona görə təzə klonda `test@gmail.com` ilə sadə `curl`
sorğusu `201` qaytarır. Və açığını desək, aşağıdakı endpoint-lərdən yalnız
üçü tapşırıqda tələb olunur — `POST /events`, `POST /events/{id}/registrations`,
`GET /events/{id}` — qalanı (siyahı, yeniləmə, silmə, ləğv, admin/users
sessiya endpoint-ləri, bütün test paneli) onun üzərinə özüm əlavə etdiyim
hissədir.

---

## Mündəricat

- [Sürətli başlanğıc](#sürətli-başlanğıc)
- [Layihə strukturu](#layihə-strukturu)
- [Test paneli](#test-paneli)
- [API icmalı](#api-icmalı)
- [Dizayn qərarları və texniki suallar](#dizayn-qərarları-və-texniki-suallar)
- [Testlər](#testlər)
- [Xəta formatı](#xəta-formatı)

---

## Sürətli başlanğıc

Hər iki yolla bir neçə dəqiqə çəkir. Ya Docker lazımdır, ya da Node.js ≥ 20
və PostgreSQL 14+ — ikisi birdən yox.

```bash
git clone https://github.com/221AP221/gemba-event-registration-api.git
cd gemba-event-registration-api
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

`.env.example` işlək lokal susmaya görə dəyərlərlə gəlir, o cümlədən demo admin
açarı (`ADMIN_API_KEY=local-admin-key`). Lokal istifadədən başqa hər yerdə
**bunu dəyişin**.

### Variant A — Docker (ən sürətli, başqa heç nə quraşdırmaq lazım deyil)

```bash
docker compose up --build
```

Postgres-i və API-ni birlikdə qaldırır, bütün miqrasiyaları avtomatik tətbiq
edir və hər şeyi `http://localhost:3000` ünvanında təqdim edir:

| Ünvan | Nə |
|---|---|
| `http://localhost:3000/` | Təqdimat (landing) səhifəsi |
| `http://localhost:3000/app` | İnteraktiv test paneli |
| `http://localhost:3000/docs` | Swagger UI (OpenAPI) |
| `http://localhost:3000/health` | Sağlamlıq yoxlaması |

Admin açarı `.env` faylından (`ADMIN_API_KEY`) oxunur. `Ctrl+C` ilə dayandırın;
`docker compose down -v` verilənlər bazası həcmini də silir.

### Variant B — Lokal Node + lokal/uzaq Postgres

```bash
createdb gemba_dev          # bir dəfə; və ya mövcud istənilən Postgres bazasından istifadə edin
npm install
# Postgres postgres:postgres@localhost:5432 deyilsə, .env-də DATABASE_URL-i dəyişin
npm run migrate             # events / registrations / users cədvəllərini yaradır
npm run dev                 # http://localhost:3000, hot reload ilə
```

İstehsal (production) build:

```bash
npm run build
npm start
```

## Layihə strukturu

```
src/
  app.ts                 Express tətbiqinin qurulması (middleware, marşrutlar, xəta emalı)
  server.ts               Proses giriş nöqtəsi (listen, nəzakətli dayandırma)
  config/env.ts           Tiplənmiş mühit konfiqurasiyası
  db/knex.ts               Ümumi bağlantı hovuzu (connection pool)
  db/types.ts              DB sətri <-> API DTO çevrilməsi
  schemas/                 Zod sorğu doğrulama sxemləri
  middleware/              validate, errorHandler, rateLimiter
  routes/ controllers/ services/   Standart laylı REST strukturu
  docs/openapi.yaml        Əllə yazılmış OpenAPI 3.0 spesifikasiyası (/docs ünvanında)
migrations/                Knex miqrasiyaları (sxem + CHECK məhdudiyyətləri)
tests/                     Jest + Supertest, o cümlədən paralellik stress testləri
```

Laylar: **routes** (HTTP + doğrulama bağlantısı) → **controllers** (sorğu/cavab
formalaşdırma) → **services** (biznes məntiqi + tranzaksiyalar) → **knex** (SQL).
Hər lay yalnız özündən aşağıdakı lay haqqında məlumatlıdır.

---

## Test paneli

`GET /` bir təqdimat səhifəsi verir. `GET /app` isə daha işlək bir şey
verir: API-ni inkişaf zamanı əl ilə sınamaq üçün qurduğum kiçik bir panel
(`public/app.html`, eyni mənşə, əlavə quraşdırma yoxdur) — hər şeyi əl ilə
`curl`-la yazmaqdansa klikləmək daha sürətlidir. Bu rahatlıq üçündür, API
müqaviləsinin bir hissəsi deyil.

Panel server tərəfdə yoxlanılan bir giriş ekranı ilə açılır:
**İstifadəçi** e-poçtla daxil olur — e-poçtun özü kimlikdir, bu sistemdə
heç yerdə parol yoxdur — **Admin** `ADMIN_API_KEY` dəyəri ilə daxil olur,
sadəcə baxmaq istəyənlər üçün isə yalnız oxuma rejimində qonaq seçimi var.
Daxil olandan sonra tədbirlər lövhəsi hamısını göstərir, səhifədə 12 ədəd,
bütün tədbirlər üzrə axtarıla bilən, karta klikləmək isə tam məlumat,
tutum və iştirakçı siyahısı olan **Tədbir təfərrüatı** modalını açır.

Hər yerdə bir qayda var: iştirakçının real e-poçtu və ləğv ("✕") düyməsi
yalnız adminə, ya da öz qeydiyyatına baxan həmin iştirakçıya göstərilir —
başqa heç kimə. Ləğv həmişə əvvəlcə təsdiq istəyir. Daxil olmuş istifadəçi
**"Qeydiyyatlarım"** görünüşündə bütün tədbirlər üzrə qeydiyyatlarını
görür, admin isə ixtiyari icazə siyahısını idarə etmək üçün
**"İstifadəçilər"** düyməsini alır.

![GEMBA test paneli](docs/screenshot.png)


## API icmalı

Tam interaktiv spesifikasiya: `GET /docs` (Swagger UI) və ya
`GET /openapi.json` (xam spesifikasiya). Qısa icmal:

| Metod | Yol | Təsvir |
|---|---|---|
| POST | `/api/v1/events` | Tədbir yarat |
| GET | `/api/v1/events` | Tədbirlərin siyahısı (səhifələnmiş — `?page=&pageSize=`, susmaya görə `pageSize=12`, ən yeni yaradılan birinci; `?upcomingOnly=true`; `?search=` ad/məkan/təsvir üzrə, böyük-kiçik hərfə həssas deyil; `?sort=createdAt_desc\|startsAt_asc\|startsAt_desc`) |
| GET | `/api/v1/events/:id` | Bir tədbiri gətir |
| PATCH | `/api/v1/events/:id` | Tədbiri yenilə |
| DELETE | `/api/v1/events/:id` | Tədbiri sil (qeydiyyatlar da silinir — cascade) |
| GET | `/api/v1/events/:id/registrations` | Tədbirin qeydiyyatlarının siyahısı |
| POST | `/api/v1/events/:id/registrations` | İştirakçını qeydiyyatdan keçir |
| DELETE | `/api/v1/events/:id/registrations/:registrationId` | Qeydiyyatı ləğv et |
| GET | `/health`, `/health/ready` | Canlılıq / DB hazırlıq yoxlamaları |
| GET | `/api/v1/admin/session` | `X-Admin-Key`-i yoxla (panelin giriş ekranı üçün — 3 məcburi endpoint-dən biri deyil) |
| GET | `/api/v1/users/session` | `X-Participant-Email`-in düzgün formatda olduğunu yoxlayır, icazə siyahısı aktivdirsə isə əlavə olaraq icazə siyahısında olduğunu və ya ən azı bir qeydiyyatı olduğunu da yoxlayır (panelin giriş ekranı üçün — 3 məcburi endpoint-dən biri deyil) |
| GET | `/api/v1/users/registrations` | `X-Participant-Email` üçün bütün tədbirlər üzrə qeydiyyatlar (panelin "Qeydiyyatlarım" görünüşü üçün — 3 məcburi endpoint-dən biri deyil) |
| POST | `/api/v1/admin/users` | İcazə siyahısına e-poçt və ya `*@domen.tld` əlavə et (`X-Admin-Key` tələb olunur — bax: "Qeydiyyatçı icazə siyahısı") |
| GET | `/api/v1/admin/users` | İcazə siyahısına bax (`X-Admin-Key` tələb olunur) |

> **Sahə adı alternativləri (alias).** Tapşırığın adlandırması (tədbirdə
> `name`/`date`, qeydiyyatda `name`/`email`) bu API-nin daha zəngin sahə
> adlarının (`title`/`startsAt`, `participantName`/`participantEmail`)
> alternativi kimi qəbul edilir — müştəriniz üçün hansı rahatdırsa
> istifadə edin. `date` ya tam ISO 8601 tarix-vaxtı, ya da sadə `YYYY-MM-DD`
> tarixi qəbul edir. Cavablar həmişə eyni dəyər üçün hər iki adı daxil edir,
> yəni cavabı oxuyarkən də istənilən adlandırma işləyir.

> Yuxarıdakı hər yol `/api/v1` prefiksi olmadan da işləyir (məs.
> `POST /events`, `GET /events/{id}`).

### Nümunə: tədbir yaratmaq

```bash
curl -X POST http://localhost:3000/api/v1/events \
  -H 'Content-Type: application/json' \
  -d '{
    "title": "Tech Meetup Baku",
    "description": "Monthly meetup for backend engineers",
    "location": "WeWork, Baku",
    "startsAt": "2027-03-15T17:00:00.000Z",
    "capacity": 100
  }'
```

Tapşırıqdakı sahə adları ilə (`name`/`date`, hər ikisi də qəbul olunur —
yuxarıdakı "Sahə adı alternativləri" bölməsinə baxın):

```bash
curl -X POST http://localhost:3000/events \
  -H 'Content-Type: application/json' \
  -d '{"name":"Tech Meetup Baku","date":"2027-03-15T17:00:00.000Z","capacity":100}'
```

```json
{
  "id": "422ff583-2b89-4e51-a576-4b561ded8b38",
  "title": "Tech Meetup Baku",
  "description": "Monthly meetup for backend engineers",
  "location": "WeWork, Baku",
  "startsAt": "2027-03-15T17:00:00.000Z",
  "capacity": 100,
  "registeredCount": 0,
  "remainingSpots": 100,
  "createdAt": "2026-12-07T18:49:32.647Z",
  "updatedAt": "2026-12-07T18:49:32.647Z"
}
```

### Nümunə: tədbiri gətirmək

```bash
curl http://localhost:3000/api/v1/events/422ff583-2b89-4e51-a576-4b561ded8b38
```

```json
{
  "id": "422ff583-2b89-4e51-a576-4b561ded8b38",
  "title": "Tech Meetup Baku",
  "name": "Tech Meetup Baku",
  "description": "Monthly meetup for backend engineers",
  "location": "WeWork, Baku",
  "startsAt": "2027-03-15T17:00:00.000Z",
  "date": "2027-03-15T17:00:00.000Z",
  "capacity": 100,
  "registeredCount": 1,
  "remainingSpots": 99,
  "createdAt": "2026-12-07T18:49:32.647Z",
  "updatedAt": "2026-12-07T18:49:32.685Z"
}
```

Naməlum id → `404 NOT_FOUND`; yanlış formatlı id → `400 VALIDATION_ERROR`.

### Nümunə: iştirakçını qeydiyyatdan keçirmək

```bash
curl -X POST http://localhost:3000/api/v1/events/422ff583-2b89-4e51-a576-4b561ded8b38/registrations \
  -H 'Content-Type: application/json' \
  -d '{ "participantName": "Fuad Mammadov", "participantEmail": "fuad@example.com" }'
```

Tapşırıqdakı `name`/`email` sahə adları ilə, prefiksiz yolda:

```bash
curl -X POST http://localhost:3000/events/422ff583-2b89-4e51-a576-4b561ded8b38/registrations \
  -H 'Content-Type: application/json' \
  -d '{"name":"Fuad Mammadov","email":"fuad@example.com"}'
```

Uğurlu cavab → `201`:

```json
{
  "id": "c1db99e4-1cbf-440c-8713-b7a958514143",
  "eventId": "422ff583-2b89-4e51-a576-4b561ded8b38",
  "participantName": "Fuad Mammadov",
  "participantEmail": "fuad@example.com",
  "createdAt": "2026-12-07T18:49:32.685Z",
  "cancellationToken": "e3c43e3c-778f-4c8a-838a-7a02ebcc8bd6"
}
```

Tədbir doludursa → `409 EVENT_FULL`. E-poçt bu tədbir üçün artıq
qeydiyyatdadırsa → `409 DUPLICATE_REGISTRATION`. Tədbir artıq başlayıbsa →
`409 EVENT_IN_PAST`. (Yalnız istəyə bağlı icazə siyahısı aktivdirsə —
`ENFORCE_EMAIL_ALLOWLIST=true` — siyahıda olmayan e-poçt `403
EMAIL_NOT_ALLOWED` alır; aşağıdakı "Qeydiyyatçı icazə siyahısı" bölməsinə
baxın.)

**`cancellationToken`-i saxlayın** — o yalnız bir dəfə, məhz burada qaytarılır
və bu qeydiyyatı sonradan ləğv etmək üçün lazımdır. Növbəti bölməyə baxın.

### Nümunə: qeydiyyatı ləğv etmək

Saxlanmış token ilə (qeydiyyatdan keçən eyni brauzerdən işləyir):

```bash
curl -X DELETE http://localhost:3000/api/v1/events/422ff583-2b89-4e51-a576-4b561ded8b38/registrations/c1db99e4-1cbf-440c-8713-b7a958514143 \
  -H 'X-Cancellation-Token: e3c43e3c-778f-4c8a-838a-7a02ebcc8bd6'
```

Və ya yalnız qeydiyyatda istifadə etdiyiniz e-poçtla "daxil olmaqla" (istənilən
cihazdan işləyir, saxlanmış token tələb olunmur):

```bash
curl -X DELETE http://localhost:3000/api/v1/events/422ff583-2b89-4e51-a576-4b561ded8b38/registrations/c1db99e4-1cbf-440c-8713-b7a958514143 \
  -H 'X-Participant-Email: fuad@example.com'
```

Uğurlu cavab → `204 No Content`. Heç bir kimlik məlumatı yoxdursa/uyğun
gəlmirsə → `403 FORBIDDEN`. Bunun niyə mövcud olduğu, üçüncü (təşkilatçı)
seçim və siyahı endpoint-ində e-poçt görünürlüyünün necə eyni qaydada
məhdudlaşdırıldığı üçün aşağıdakı **"Ləğvetmə üçün sahiblik modeli"**
bölməsinə baxın.

---

## Dizayn qərarları və texniki suallar

Tapşırıq açıq şəkildə deyir ki, əsl qiymətləndirilən şey paralel qeydiyyat
və yük altında performansdır, ona görə bu bölmə məhz onlara girir — bunlar
tapşırığın README-də cavablandırılmasını istədiyi "əlavə texniki
suallar"dır.

### Paralel qeydiyyat zamanı həddindən artıq qeydiyyat (overbooking) necə qarşısı alınır?

`events` cədvəlində `registered_count` sütunu var və o real qeydiyyat
sətirlərinin sayı ilə sinxron saxlanılır. Qeydiyyat tranzaksiya daxilində tək
bir SQL ifadəsidir:

```sql
UPDATE events
SET registered_count = registered_count + 1
WHERE id = $1 AND registered_count < capacity
RETURNING *;
```

Postgres bu ifadənin davamiyyəti müddətində hədəf tədbir üzərində sətir
səviyyəsində yazma kilidi (row-level write lock) götürür. İki sorğu eyni
tədbir üçün yarışarsa, ikincinin `UPDATE`-i birinci tranzaksiya commit və ya
rollback olana qədər **gözləyir** — sonra `WHERE` şərtini artıq cari olan
`registered_count` ilə yenidən qiymətləndirir. Bunun nəticələri:

- Eyni anda neçə sorğu gəlməsindən asılı olmayaraq tutum heç vaxt aşıla
  bilməz (`tests/concurrency.test.ts`-də tutumu 5 olan tədbirə 30 eyni
  zamanlı sorğu göndərib məhz 5-nin uğurlu olduğunu yoxlamaqla təsdiqlənib).
- Yalnız **eyni tədbirə** aid sorğular bir-birinə qarşı növbələnir. Fərqli
  tədbirlərin qeydiyyatları tam paralel işləyir — qlobal kilid yoxdur, buna
  görə sistem ümumi trafikə yox, fərqli tədbirlərin sayına görə
  miqyaslanır.
- Ayrıca `SELECT ... FOR UPDATE` + `COUNT(*)` gediş-gəlişi lazım deyil — tək
  ifadə yoxlama-və-tutmanı atomik şəkildə edir; bu həm daha sadədir, həm də
  kilid daha az müddət saxlanılır (klassik pessimist kilidləmə
  nümunəsindəki "seç, sonra bəlkə daxil et" ardıcıllığından fərqli olaraq).

### Təkrar qeydiyyatın qarşısı necə alınır?

`(event_id, participant_email)` üzərində unikal indeks əsl təminatdır — tətbiq
səviyyəli yoxlama deyil (o özü də yarış vəziyyəti olardı: iki sorğu hər ikisi
"bu e-poçt var?" yoxlamasından keçib sonra daxil edə bilərdi). Qeydiyyat
INSERT-i yuxarıdakı tutum UPDATE-i ilə **eyni tranzaksiyadadır**; INSERT
unikal məhdudiyyəti pozarsa, bütün tranzaksiya, o cümlədən tutum artımı
geri qaytarılır — yəni rədd edilmiş təkrar heç vaxt yer tutmur. Bu da
paralellik testi ilə əhatə olunub: eyni tədbirə eyni e-poçtla 15 eyni zamanlı
sorğu nəticədə məhz bir qeydiyyat yaradır.

### Son boş yerə iki nəfər eyni anda yazılmağa çalışsa nə baş verir?

Onlardan yalnız biri yeri alır. "Çox güman ki" yox — dizayn bunu təmin
edir. Qeydiyyat tranzaksiya daxilində tək atomik şərti
`UPDATE ... WHERE registered_count < capacity` ifadəsidir, buna görə
Postgres iki sorğunu köhnəlmiş vəziyyəti oxumağa qoymaq əvəzinə tədbir
sətrinin kilidində ardıcıllaşdırır. Tutum 100, 99 nəfər artıq yazılıb, A
və B eyni millisaniyədə göndərir — addım-addım izləyək:

1. A və B hər biri öz tranzaksiyasını açır və eyni şərti `UPDATE`-i (yuxarıda)
   göndərir. Postgres onlardan birinə (məsələn A) sətir kilidini verir.
2. A-nın `WHERE registered_count < capacity` şərti `99 < 100` → doğrudur.
   Sayğac 100 olur, A-nın qeydiyyat `INSERT`-i keçir, A commit edir →
   **`201`**.
3. B-nin `UPDATE`-i kilidə görə gözləyirdi. A commit edəndən sonra Postgres
   B-nin `WHERE` şərtini yeni sətirə qarşı yenidən yoxlayır: `100 < 100` →
   yalan. Sıfır sətir dəyişir.
4. Xidmət sıfır dəyişən sətir görüb **`409 EVENT_FULL`** qaytarır; B üçün
   heç nə yazılmır.

Yer yalnız birinə çatır, heç vaxt ikisinə yox. Təhlükəli alternativ —
`SELECT COUNT(*)`, sonra `INSERT` — hər ikisinin "99" oxuyub hər ikisinin
yazmasına yol açardı (101/100). Burada yoxlama və tutma tək atomik
ifadədir, `CHECK (registered_count <= capacity)` verilənlər bazası
məhdudiyyəti isə ikinci müdafiə xəttidir. `tests/concurrency.test.ts` ilə
təsdiqlənib (30 eyni zamanlı sorğu, tutum 5 → dəqiq 5 uğurlu, 25
`EVENT_FULL`; sayğac, sətir sayı və HTTP nəticələri üst-üstə düşür).

### 100 000 nəfər bir dəqiqə ərzində qeydiyyata çalışsa nə olar?

Düzgünlük tərəfi bundan heç nə hiss etmir — yuxarıdakı tutum yoxlaması
neçə sorğu gəldiyinə məhəl qoymur. Hiss edən şey ötürmə qabiliyyətidir, və
həlli sadalamazdan əvvəl niyəsini dürüst demək lazımdır.

Hesablama belədir: 60 saniyəyə 100 000 sorğu orta hesabla təxminən
1 700/san deməkdir, qeydiyyat açılan anda isə ehtimal ki, çox daha kəskin
bir zirvə olacaq. Bunların hamısı **eyni tədbir sətrinə** düşür, həmin
sətir isə hər tranzaksiyada kilidlənir, ona görə yazmalar paralel yox,
növbə ilə icra olunur. Bir qeydiyyat tranzaksiyası bir neçə millisaniyə
çəkirsə, tək sətir saniyədə yəqin ki bir neçə yüz qeydiyyatı qaldıra bilər
— bu da bütün partlayışın boşalmasının bir dəqiqə yox, bir neçə dəqiqə
çəkəcəyi deməkdir, halbuki insanlar bir dəqiqə gözləyir. Bunu qeyd etmək
istəyirəm: bu təxmindir — layihədə paralellik üçün düzgünlük testi var,
100 000 miqyaslı yük testi yoxdur, ona görə real qərar üçün bunlara
güvənmədən əvvəl ölçmək lazımdır.

Əslində əvvəlcə sınan şey düzgünlük deyil — tutum heç vaxt aşılmır,
təkrarlar da daxil ola bilmir. Sınan şey ötürmə qabiliyyəti və
əlçatanlıqdır:

1. Sorğular sətir kilidində növbəyə düzülür və hər biri bir DB bağlantısı
   tutur.
2. Bağlantı hovuzu (`connection_limit`) tükənir; qalan sorğular hovuzda
   gözləyir, gecikmə artır, müştərilər timeout alır.
3. Timeout alan müştərilər təkrar cəhd edir və yükü artırır (retry storm);
   hovuz paylaşıldığı üçün əlaqəsiz endpoint-lər (tədbir siyahısı və s.) də
   yavaşlayır.

**Necə həll edərdim (ardıcıllıqla):**

1. **PgBouncer + düzgün hovuz ölçüsü + qısa timeout-lar** — verilənlər
   bazasını və API-nin qalan hissəsini partlayışdan qoruyur.
2. **İdempotentlik açarları və müştəri üzrə daha sərt sorğu limiti** —
   müştərinin təkrar cəhdləri yeni yük sayılmır.
3. **"Qəbul etməni" "commit"-dən ayırmaq:** qarşıya virtual gözləmə otağı
   və/və ya növbə qoymaq (`202 Accepted` → işçilər (workers) qeydiyyatları
   sətrin dayana biləcəyi sürətlə yazır → müştəri nəticəni polling/e-poçtla
   öyrənir). Tək qaynar sətir üçün əsl həll budur, çünki eyni anda bloklanmış
   minlərlə bağlantını aradan qaldırır.
4. **Yenə kifayət etmirsə:** DB-ni həqiqət mənbəyi saxlamaqla sürətli
   qapıçı kimi atomik yaddaş sayğacı (Redis `DECR`) və ya tutumu bir neçə
   sayğac sətrinə bölmək (sharded counters), beləliklə partlayış bir neçə
   kilid arasında yayılsın.

Redis və ya sharding ilə başlamazdım. İndiki dizaynın tək həqiqət mənbəyi
var — Postgres — və bu, həqiqətən izah etmək asandır; o ikisi isə yalnız
sadə addımların kifayət etmədiyi ölçmələrlə sübut olunandan sonra götürülən
uyğunsuzluq riski gətirir. Həm də maraqlıdır: tutum tələbə bərabər olanda
(100 000 yer, 100 000 nəfər) "dolanda tez rədd et" qısa yolu demək olar
heç kömək etmir — demək olar hər sorğu qanuni uğurdur, xərc elə ardıcıl
yazmaların özüdür, boş yerə rədd olunan sorğular yox.

### Qeydiyyatçı icazə siyahısı

Bu, ixtiyari və susmaya görə söndürülüdür — qutudan çıxan kimi, sintaksisi
düzgün olan istənilən e-poçt tapşırıqda təsvir olunduğu kimi qeydiyyatdan
keçə bilər. `.env`-də `ENFORCE_EMAIL_ALLOWLIST=true` yazıb yenidən
başlatsanız, daha sərt rejimə keçir: heç bir e-poçt əvvəlcə icazə
siyahısına düşmədən heç nəyə qeydiyyatdan keçə bilmir, nöqtə — bu, admin
daxil olmaqla hər çağırışçıya aiddir. Yoxlama `RegistrationService.register`-in
ən əvvəlində, tutumu tutan tranzaksiya hələ başlamamış işlədilir, uğursuz
olarsa `403 EMAIL_NOT_ALLOWED` qayıdır.

İcazə siyahısı ayrıca `users` cədvəlindədir (miqrasiya
`20260101000004_create_users_table.js`) və iki admin-yalnız endpoint ilə
idarə olunur:

- `POST /api/v1/admin/users` — qeyd əlavə edir. `email` ya dəqiq ünvandır
  (`"jane@acme.test"` — məhz bu şəxs), ya da `"*@domen.tld"` wildcard-dır
  (`"*@acme.test"` — o domendəki hər kəs); beləliklə, etibarlı təşkilatın
  hamısını əlavə edəndə hər ünvanı ayrıca daxil etmək lazım gəlmir.
- `GET /api/v1/admin/users` — cari icazə siyahısına baxır.

Hər ikisi `X-Admin-Key` tələb edir — başqasının qeydiyyatını ləğv etməklə
eyni etibar səviyyəsi. Dublikat qeyd əlavə etmə cəhdi `409 DUPLICATE_USER` qaytarır. Hər iki
endpoint hər iki rejimdə işləyir. `.env.test` testlərdə siyahının əhatə
olunması üçün məcburiyyəti aktivləşdirir.

Miqrasiya bir wildcard sətri — `*@example.com` — əvvəlcədən daxil edir ki,
daxili test paneli və `npm test` əlavə qurulum olmadan işləsin; real
yerləşdirmə (deployment) bu seed-ə güvənmək əvəzinə öz real qeydlərini əlavə
edir. Test panelinin admin görünüşündəki **"İstifadəçilər"** düyməsi API-yə
birbaşa toxunmadan qeydlərə baxmağa və əlavə etməyə imkan verir.

Bu həm də panelin İstifadəçi-girişindəki "toyuq-yumurta" problemini həll
edir: `GET /api/v1/users/session` indi "icazə siyahısındadır" və ya "mövcud
qeydiyyatı var" şərtlərindən birini qəbul edir — admin tərəfindən əvvəlcədən
təsdiqlənmiş şəxs daxil olub ilk qeydiyyatını edə bilir; əks halda qeydiyyat
yaratmaq üçün daxil olmaq üçün əvvəlcə qeydiyyatın mövcud olması lazım
olardı.

### Ləğvetmə üçün sahiblik modeli

Tapşırığın üç məcburi endpoint-i autentifikasiyadan ümumiyyətlə bəhs
etmir və tam hesab sistemi (qeydiyyat, giriş, sessiyalar, parol
sıfırlama) qeydiyyat/tutum məntiqi ətrafında qurulmuş tapşırıq üçün çox
böyük sahədir. Lakin `DELETE .../registrations/:id`-ni **heç bir yoxlama
olmadan** təqdim etməyin real, aşkar problemi var: qeydiyyat id-sini görən
və ya təxmin edən hər kəs yad adamın qeydiyyatını ləğv edə bilər. Bu
nəzəri deyil — qeydiyyat id-ləri ictimai `GET /events/:id/registrations`
siyahısında qaytarılır, yəni gizli də deyil.

Həll tam autentifikasiya tələb etmir, yalnız **bu bir yazma əməliyyatı üzərində
sahiblik sübutu** lazımdır; buna görə dizayn yüngül üç yollu yoxlamadır və
`RegistrationService.cancel`-də (`src/services/registration.service.ts`)
tətbiq olunur:

1. **Özünəxidmət, cihaza bağlı — `X-Cancellation-Token`.** Hər qeydiyyata
   təsadüfi UUID verilir (`cancellation_token`, `crypto.randomUUID()` ilə
   yaradılır və `registrations` cədvəlində saxlanılır) və o yalnız **bir
   dəfə**, `POST .../registrations`-in `201` cavab gövdəsində qaytarılır.
   Ləğv etmək üçün çağırışçı eyni dəyəri `X-Cancellation-Token` başlığı
   kimi göndərir. Bundan sonra heç vaxt yenidən qaytarılmır — nə
   `GET /events/:id`-də, nə də qeydiyyat siyahısında — yəni eyni tədbirə
   baxan başqalarına sızacaq heç nə yoxdur. Müqayisə sabit-zamanlıdır
   (`crypto.timingSafeEqual`) ki, ləğv cəhdi cavab müddəti fərqləri ilə
   tokeni bayt-bayt təxmin etmək üçün istifadə oluna bilməsin.
2. **Özünəxidmət, "e-poçtla giriş" — `X-Participant-Email`.** Yuxarıdakı
   token yalnız qeydiyyatdan keçən brauzerdə işləyir (həmin brauzerin
   `localStorage`-ində saxlanılır). Şəxsə qeydiyyatını saxlanmış vəziyyət
   olmadan *istənilən* cihazdan idarə etməyə imkan vermək üçün server
   həmçinin qeydiyyatda istifadə olunan e-poçtu `X-Participant-Email`
   kimi qəbul edir və saxlanmış `participant_email` ilə böyük-kiçik hərfə
   həssas olmadan müqayisə edir. Bu parol deyil — iştirakçının e-poçtunu
   bilən hər kəs bundan istifadə edə bilər — lakin bu, "qeydiyyatdan
   keçdiyiniz e-poçt" ilə eyni etibar səviyyəsidir, parolsuz qeydiyyat
   axını üçün tanış zehni modeldir və təkrar-qeydiyyat yoxlamasının artıq
   həmin e-poçtu iştirakçının kimliyi saydığından zəif deyil.
3. **Təşkilatçı imtiyazı — `X-Admin-Key`.** Sorğu əvəzində `ADMIN_API_KEY`
   mühit dəyişəninə uyğun gələn `X-Admin-Key` təqdim edərsə, token və ya
   e-poçtdan asılı olmayaraq **istənilən** qeydiyyatı ləğv edə bilər. Bu,
   "mən təşkilatçıyam, kiminsə adından ləğv etməyə icazə verin" yoludur.
   `ADMIN_API_KEY` ixtiyaridir və susmaya görə təyin olunmayıb — heç vaxt
   təyin etməsəniz, bu yol sadəcə heç vaxt ödənilə bilməz. Müqayisə hər iki
   tərəfi kəsib (trim) müqayisə edir ki, Windows-da redaktə olunmuş `.env`
   faylındakı artıq boşluq və ya `\r` əks halda düzgün açarın səssizcə
   uyğun gəlməməsinə səbəb olmasın.

Üçünün heç biri təqdim olunmursa/uyğun gəlmirsə → `403 FORBIDDEN`. Eyni
`X-Admin-Key` / `X-Participant-Email` cütü e-poçtların **oxunmasına** da nəzarət
edir: `GET /events/:id/registrations` hər kəsə hər qeydiyyatçının **adını**
göstərir (tapşırığın öz "kim qeydiyyatdadır" tələbi), lakin hər
`participantEmail`/`email` sahəsini sabit yer tutucu ilə gizlədir, yalnız
sorğu admindən gəlirsə və ya qeydiyyatçının öz e-poçtundan (`X-My-Email`, eyni
qaydada müqayisə olunur) gəlirsə göstərir — beləliklə, bir iştirakçı yalnız
siyahını açmaqla başqasının e-poçt ünvanını topalaya bilməz. Bax:
`src/controllers/event.controller.ts`-də `maskEmailsUnlessAuthorized`.

Test paneli (`public/app.html`) bunu başlıqları birbaşa ifşa etmək əvəzinə
real **giriş ekranı** ilə əhatə edir (yuxarıda "Test paneli"nə baxın):
istifadəçi kimi daxil olmaq daxil edilmiş e-poçtu yadda saxlayır və hər siyahı
sorğusunda `X-My-Email` kimi (öz sətrinin gizliliyini açmaq üçün), ləğvdə isə
`X-Participant-Email` kimi (saxlanmış token olmadıqda ehtiyat yol) göndərir;
admin kimi daxil olmaq isə açarı əvvəlcə `GET /api/v1/admin/session` ilə
yoxlayır, sonra saxlayır və həm siyahı, həm də ləğv sorğularında
`X-Admin-Key` kimi göndərərək bütün e-poçtların gizliliyini açır və istənilən
ləğvi icazələndirir. Panel həmçinin hər qeydiyyatın tokenini yaradıldıqdan
dərhal sonra avtomatik yadda saxlayır, buna görə panel vasitəsilə yenicə
qeydiyyatdan keçdiyiniz şeyi ləğv etmək hansı rolun daxil olmasından asılı
olmayaraq əlavə addım tələb etmir.

`GET /api/v1/admin/session` (`src/routes/admin.routes.ts`) tapşırığın üç
məcburi endpoint-indən biri **deyil** — o yalnız giriş ekranının yanlış admin
açarını dərhal, aydın mesajla rədd etməsi üçün mövcuddur; əks halda açar
qəbul edilib yalnız ilk ləğv cəhdində çaşdırıcı şəkildə uğursuz olardı. O,
`isValidAdminKey`-in hər admin-qapılı sorğuda artıq inline yerinə yetirdiyi
yoxlamadan artığını etmir; öz sessiyasını, tokenini və ya cookie-sini
yaratmır.

Burada hədlərin aydın olması üçün deyim: heç bir istifadəçi hesabı, heç
bir parol, JWT, rol və ya sessiya yoxdur, `POST /events` /
`PATCH /events/:id` isə tamamilə autentifikasiyasız qalır — bu, tapşırığa
uyğundur, çünki o yalnız üç qeydiyyat axını endpoint-ini təsvir edir. Tək
paylaşılan admin açarı real çox-təşkilatçılı avtorizasiya deyil; bu bir
dəfə yoxlanılan tək sirr, istifadəçi üzrə audit izi olmadan. Və
e-poçt-kimlik açıq-aydın parol deyil — sistemin həmin e-poçta onsuz da
verdiyi etibar səviyyəsində sadəcə bir kimlik iddiasıdır. İstehsal
sistemi bunların hamısını real autentifikasiya ilə əvəz edərdi (növbəti
bölmə). Amma tapşırıq həcmli bir API üçün bu, həqiqətən önəmli olan
boşluqları bağlayır — yad adamın adından ləğv, başqa iştirakçıların
e-poçtlarının toplanması — heç kimin istəmədiyi tələbləri uydurmadan.

### Niyə oxuma zamanı `COUNT(*)` əvəzinə sayğac sütunu?

`COUNT(*)` hər tutum yoxlamasında qeydiyyatlar cədvəlinin skan edilməsini
tələb edərdi və yarışsız olmaq üçün yenə də tədbir sətri üzərində `FOR UPDATE`
kilidi lazım olardı — yəni sayğac yanaşmasından heç nə qazandırmır, yük
altında isə daha yavaşdır. Sayğac real sətirlərlə yalnız hər ikisini eyni
tranzaksiyada dəyişməklə sinxron saxlanılır (qeydiyyat: insert + artırma;
ləğv: delete + azaltma); `CHECK (registered_count <= capacity)` və
`CHECK (registered_count >= 0)` məhdudiyyətləri isə bu invariantı unudan
gələcək kod yollarına qarşı son müdafiə xəttidir.

### Yüksək trafik altında nə baş verir / darboğazlar nələrdir?

- **Tədbir üzrə qaynar nöqtələr:** tutum sətrinə minlərlə paralel sorğu
  gələn çox məşhur tək bir tədbir bu sorğuları bir-birinə qarşı növbələyəcək
  (dizayna görə — overbooking-in qarşısını alan məhz budur). Bu, üfüqi
  miqyaslanmayan yeganə yerdir; bu, "paylaşılan limiti düzgün tətbiq et"
  tələbinə xasdır, bu implementasiyaya xas deyil. Adi tədbirlər üçün bu problem deyil; çox böyük partlayış üçün aşağıdakı
  "100 000 nəfər bir dəqiqə ərzində..." bölməsinə baxın.
- **Bağlantı hovuzunun ölçüsü:** Knex hovuz ölçüsü `DATABASE_URL`-in
  `connection_limit` parametri ilə idarə olunur (`src/db/knex.ts`). Yük
  altında ilk darboğaz adətən verilənlər bazasının özü yox, hovuzun tükənməsi
  olur; bu, bilərəkdən sərt kodlanmaq əvəzinə konfiqurasiya kimi açıqdır.
- **İndekslər:** siyahı üçün `events(starts_at)`, `registrations(event_id)`
  və unikal `(event_id, participant_email)` indeksi bu API-nin işlətdiyi
  hər sorğunu əhatə edir; heç bir qaynar yolda tam cədvəl skanı yoxdur.
- **Sorğu limiti** (`express-rate-limit`) yuxarıdakılardan asılı olmayaraq
  tək müştərinin xidməti basdırmasından qoruyur.
- **Üfüqi miqyaslanma:** API vəziyyətsizdir (yaddaşda sessiya və ya keş
  yoxdur), buna görə kod dəyişikliyi olmadan yük balanslayıcının arxasında
  üfüqi miqyaslanır; növbəti miqyaslanacaq şey Postgres-in özü olardı
  (`GET` trafiki üçün oxuma replikaları, çünki bütün yazmalar zatən əsas
  serverə gedir).

### Daha böyük istehsal sistemi üçün nə dəyişərdi?

- **Real autentifikasiya/avtorizasiya** — ləğvetmə indi yüngül sahiblik
  yoxlamasına malikdir (yuxarıda "Ləğvetmə üçün sahiblik modeli"nə baxın),
  lakin `POST /events` / `PATCH /events/:id` / `DELETE /events/:id` hələ də
  tamamilə açıqdır; istehsal sistemi bunlardan irəli getməzdən əvvəl real
  hesablar və rollar (təşkilatçı və iştirakçı) tələb edir, bugünkü tək
  paylaşılan `ADMIN_API_KEY`-i istifadəçi üzrə kimlik məlumatları və audit
  izi ilə əvəz edir.
- **İdempotentlik açarları** qeydiyyat endpoint-ində, ki, müştərinin şəbəkə
  təkrar cəhdi ikinci paralel sorğu kimi başa düşülməsin (bu gün
  funksional olaraq zərərsizdir, çünki təkrarlar zatən rədd edilir, lakin
  müştəriyə "mənim təkrar cəhdim dublikat qoruyucusuna düşdü" ilə "başqası
  artıq bu yeri tutub" arasında fərq qoymağa imkan verərdi).
- **Outbox nümunəsi / hadisələr** əgər qeydiyyat yan təsirlər (təsdiq
  e-poçtları, analitika) tətikləməlidirsə — hazırda əhatədən kənardadır və
  bilərəkdən sinxron şəkildə əlavə edilməyib, çünki qeyri-sabit e-poçt
  provayderi qeydiyyatı uğursuz edə bilməməlidir.
- **Yumşaq silmə (soft delete)** tədbirlər/qeydiyyatlar üçün, əgər audit
  izi və ya "geri al" vacibdirsə; hazırda sərt silmə var ki, bu daha
  sadədir və tapşırığın istədiyinə uyğundur.

### Niyə Prisma/TypeORM kimi ORM əvəzinə Knex?

Knex dəqiq SQL ifadəsinin forması bütün məqsəd olan yerdə
(`registration.service.ts`) tam nəzarət verir — əksər ORM sorğu qurucuları
tək şərti `UPDATE ... WHERE counter < other_column`-u xam SQL-ə keçmədən
ifadə edə bilmir; o halda ORM təhlükəsizlik əlavə etmədən dolayılıq əlavə
edir. Başqa yerlərdə (sadə CRUD) Knex sorğu qurucusu ORM qədər oxunaqlı
saxlayır.

---

## Testlər

Burada ən vacib testi göstərmək lazımdırsa, o `tests/concurrency.test.ts`-dir.
`Promise.all` ilə — await-li dövr kimi sadəcə paralel görünən bir şey yox —
real paralel bir dəstə HTTP sorğusunu real Express tətbiqi və real Postgres
vasitəsilə eyni tədbirə göndərir, sonra üç müstəqil həqiqət mənbəyinin
üst-üstə düşdüyünü yoxlayır: HTTP cavab kodları, `registrations` cədvəlindəki
real sətir sayı və `registered_count` sayğacı. Heç bir mock, heç bir
yaddaşdaxili saxlama. Test olunan risk verilənlər bazası yarış vəziyyətidir,
mock isə onu heç cür təkrar istehsal edə bilməz.

`events.test.ts` / `registrations.test.ts` CRUD, doğrulama, səhifələmə, 404-lər,
cascade silmələr, böyük-kiçik hərfə həssas olmayan təkrar-e-poçt aşkarlanması
və ləğvi (tutum yerini düzgün azad edir) əhatə edir. `users.test.ts` və
`users-allowlist.test.ts` isə giriş yoxlaması, "Qeydiyyatlarım" siyahısı və
icazə siyahısının tətbiqini (admin də daxil olmaqla) yoxlayır. `admin.test.ts`
admin açarı yoxlamasını əhatə edir.

```bash
npm test          # bütün testlər, tək işçi (paylaşılan test DB)
npm run test:watch
```

---

## Xəta formatı

Bütün xətalar eyni formada olur:

```json
{ "error": { "code": "EVENT_FULL", "message": "This event has reached its registration capacity" } }
```

| Kod | HTTP | Mənası |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Sorğu gövdəsi/query/params sxem doğrulamasından keçmədi (`error.details`-ə baxın) |
| `NOT_FOUND` | 404 | Tədbir və ya qeydiyyat mövcud deyil |
| `FORBIDDEN` | 403 | Ləğvdə: `X-Cancellation-Token`, `X-Participant-Email`, `X-Admin-Key`-dən heç biri uyğun gəlmədi — "Ləğvetmə üçün sahiblik modeli"nə baxın |
| `EMAIL_NOT_ALLOWED` | 403 | Yalnız `ENFORCE_EMAIL_ALLOWLIST=true` olduqda: `participantEmail` qeydiyyatçı icazə siyahısında deyil — "Qeydiyyatçı icazə siyahısı"na baxın |
| `EVENT_FULL` | 409 | Tədbir tutuma çatıb |
| `DUPLICATE_REGISTRATION` | 409 | Bu e-poçt bu tədbir üçün artıq qeydiyyatdadır |
| `DUPLICATE_USER` | 409 | Bu e-poçt/domen artıq icazə siyahısındadır |
| `EVENT_IN_PAST` | 409 | Tədbirin `startsAt`-ı artıq keçib |
| `CAPACITY_BELOW_REGISTERED_COUNT` | 409 | `PATCH` `capacity`-ni artıq qeydiyyatda olanların sayından aşağı təyin etməyə çalışdı |
| `RATE_LIMITED` | 429 | Bu müştəridən həddindən çox sorğu |
| `INTERNAL_ERROR` | 500 | Gözlənilməz server xətası (server tərəfdə loglanır, təfərrüat müştəridən gizlədilir) |
