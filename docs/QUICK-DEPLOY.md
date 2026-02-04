# ⚡ Быстрый деплой - шпаргалка

**Для тех, кто уже знает основы. Полная инструкция: `docs/DEPLOY-GODADDY.md`**

## 1️⃣ Сборка проекта

```bash
cd "/Users/roman/Desktop/bots/todolnik app"
npm run build
```

Проверь папку `dist/` - там должны быть файлы.

## 2️⃣ Узнай IP сервера

На сервере:
```bash
curl ifconfig.me
```

## 3️⃣ DNS в GoDaddy

1. GoDaddy.com → Войти → Мои продукты → DNS
2. Добавь A-запись:
   - Type: A
   - Name: @
   - Value: IP-адрес сервера
3. Добавь ещё одну A-запись:
   - Type: A
   - Name: www
   - Value: IP-адрес сервера

## 4️⃣ Загрузка файлов (Cyberduck)

1. Открой Cyberduck → Новое соединение → SFTP
2. Подключись к серверу
3. Перейди в `/var/www/todolnik` (или свою папку)
4. Перетащи ВСЕ файлы из `dist/` в эту папку

## 5️⃣ Настройка веб-сервера

**Apache:**
```bash
sudo nano /etc/apache2/sites-available/todolnik.conf
# Вставь конфиг (см. полную инструкцию)
sudo a2ensite todolnik.conf
sudo a2enmod rewrite
sudo systemctl reload apache2
```

**Nginx:**
```bash
sudo nano /etc/nginx/sites-available/todolnik
# Вставь конфиг из nginx.conf (отредактируй домен)
sudo ln -s /etc/nginx/sites-available/todolnik /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

## 6️⃣ SSL (HTTPS)

```bash
sudo apt install certbot python3-certbot-nginx  # или -apache
sudo certbot --nginx -d твой-домен.com -d www.твой-домен.com
```

## 7️⃣ Supabase настройки

1. app.supabase.com → Проект → Authentication → URL Configuration
2. Добавь в Redirect URLs:
   ```
   https://твой-домен.com
   https://www.твой-домен.com
   https://твой-домен.com/#profile
   https://www.твой-домен.com/#profile
   ```

## 8️⃣ Проверка

Открой `https://твой-домен.com` в браузере.

---

📖 **Подробная инструкция:** `docs/DEPLOY-GODADDY.md`
