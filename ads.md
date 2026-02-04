# Интеграция рекламы в Todolnik

## Обзор

Документ описывает варианты интеграции рекламы в приложение Todolnik, включая типы рекламы, платформы, стратегию размещения и техническую реализацию.

## Стратегия монетизации через рекламу

### Гибридная модель
Рекомендуется использовать гибридную модель: **Freemium + Ads**:
- Бесплатные пользователи видят рекламу
- Премиум пользователи не видят рекламу (дополнительная мотивация для апгрейда)
- Реклама не должна мешать основному функционалу

### Принципы размещения:
1. **Ненавязчивость:** Реклама не должна блокировать основной функционал
2. **Релевантность:** Показывать рекламу, связанную с продуктивностью и организацией
3. **Контроль:** Пользователь должен иметь возможность закрыть рекламу
4. **Производительность:** Реклама не должна замедлять приложение

---

## Типы рекламы для веб-приложений

### 1. Banner реклама (Баннерная)

**Описание:**
- Статичные или анимированные баннеры
- Размещаются в верхней или нижней части экрана
- Наименее навязчивый тип

**Где размещать:**
- Внизу экрана (над BottomNav)
- Вверху экрана (под Header)
- В списках задач/привычек (между элементами)

**Размеры:**
- 320x50 (мобильный)
- 728x90 (десктоп)
- 300x250 (средний прямоугольник)

**Плюсы:**
- ✅ Не мешает основному функционалу
- ✅ Постоянная видимость
- ✅ Легко интегрировать

**Минусы:**
- ❌ Низкий CTR (click-through rate)
- ❌ Может отвлекать

**Пример размещения:**
```tsx
// В TasksScreen, HabitsScreen, ListsScreen
<div className="fixed bottom-20 left-0 right-0 z-10">
  <AdBanner 
    slot="bottom-banner"
    format="auto"
    responsive="true"
  />
</div>
```

---

### 2. Interstitial реклама (Межстраничная)

**Описание:**
- Полноэкранная реклама
- Показывается между экранами/действиями
- Высокий CTR

**Где размещать:**
- При переходе между основными экранами (не чаще 1 раза в 5 минут)
- После завершения задачи/привычки (с вероятностью 20-30%)
- При открытии статистики (редко)

**Правила показа:**
- Не чаще 1 раза в 5-10 минут
- Не показывать при быстрых переключениях
- Всегда с кнопкой "Skip" или таймером (5 секунд)

**Плюсы:**
- ✅ Высокий CTR
- ✅ Хороший доход

**Минусы:**
- ❌ Может раздражать пользователей
- ❌ Может замедлять навигацию

**Пример реализации:**
```tsx
// Хук для управления interstitials
const useInterstitialAd = () => {
  const lastAdShown = useRef<number>(0);
  const AD_COOLDOWN = 5 * 60 * 1000; // 5 минут

  const showAd = (callback?: () => void) => {
    const now = Date.now();
    if (now - lastAdShown.current < AD_COOLDOWN) {
      callback?.();
      return;
    }

    // Показываем рекламу
    showInterstitial(() => {
      lastAdShown.current = now;
      callback?.();
    });
  };

  return { showAd };
};
```

---

### 3. Rewarded реклама (С наградой)

**Описание:**
- Пользователь смотрит рекламу и получает награду
- Добровольный просмотр
- Высокий engagement

**Награды:**
- Снять ограничение на 1 день (например, создать 4-ю привычку)
- Разблокировать расширенную статистику на день
- Дополнительное место для изображений
- Пропустить cooldown для interstitials

**Где размещать:**
- Кнопка "Watch ad to unlock" при достижении лимита
- В профиле: "Get 1 day Premium for watching ad"
- При попытке экспортировать данные (Free users)

**Плюсы:**
- ✅ Пользователь сам выбирает
- ✅ Высокий CTR
- ✅ Положительный UX

**Минусы:**
- ❌ Может снизить конверсию в Premium
- ❌ Нужно балансировать награды

**Пример UI:**
```tsx
<RewardedAdButton
  reward="Unlock 4th habit for 24 hours"
  onRewardEarned={() => {
    setTemporaryPremium(true);
    setTimeout(() => setTemporaryPremium(false), 24 * 60 * 60 * 1000);
  }}
>
  Watch Ad to Unlock
</RewardedAdButton>
```

---

### 4. Native реклама (Нативная)

**Описание:**
- Реклама, стилизованная под контент приложения
- Выглядит как часть интерфейса
- Высокий CTR и engagement

**Где размещать:**
- В списке задач (как элемент списка)
- В списке привычек (как карточка привычки)
- В рекомендациях/советах

**Пример:**
```tsx
// В TasksScreen между задачами
{tasks.map((task, index) => (
  <>
    <TaskItem task={task} />
    {index === 2 && <NativeAd slot="task-list-native" />}
  </>
))}
```

**Плюсы:**
- ✅ Не раздражает
- ✅ Высокий CTR
- ✅ Хорошо интегрируется

**Минусы:**
- ❌ Нужно четко маркировать как рекламу
- ❌ Может вводить в заблуждение

---

### 5. Video реклама (Видео)

**Описание:**
- Короткие видео (15-30 секунд)
- Может быть rewarded или interstitial
- Высокий доход

**Где размещать:**
- Как часть rewarded рекламы
- В полноэкранном режиме (interstitial)
- В модальных окнах

**Плюсы:**
- ✅ Высокий доход
- ✅ Хороший engagement

**Минусы:**
- ❌ Требует интернет
- ❌ Может раздражать

---

## Рекламные платформы

### 1. Google AdSense

**Описание:**
- Самая популярная платформа для веб-приложений
- Легкая интеграция
- Хорошие доходы

**Типы рекламы:**
- Display ads (баннеры)
- In-article ads
- In-feed ads
- Auto ads (автоматическое размещение)

**Интеграция:**
```html
<!-- В index.html -->
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-XXXXXXXXXX"
     crossorigin="anonymous"></script>
```

```tsx
// React компонент
const AdSenseBanner = () => {
  useEffect(() => {
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (e) {
      console.error('AdSense error', e);
    }
  }, []);

  return (
    <ins
      className="adsbygoogle"
      style={{ display: 'block' }}
      data-ad-client="ca-pub-XXXXXXXXXX"
      data-ad-slot="XXXXXXXXXX"
      data-ad-format="auto"
      data-full-width-responsive="true"
    />
  );
};
```

**Требования:**
- Минимум 18 лет
- Собственный домен
- Контентная политика
- Privacy Policy

**Плюсы:**
- ✅ Легкая интеграция
- ✅ Хорошие доходы
- ✅ Надежная платформа

**Минусы:**
- ❌ Строгие правила
- ❌ Может заблокировать аккаунт
- ❌ Нужен трафик для одобрения

---

### 2. Google AdMob (для PWA)

**Описание:**
- Специально для мобильных приложений и PWA
- Лучше работает на мобильных устройствах
- Высокие доходы

**Типы рекламы:**
- Banner
- Interstitial
- Rewarded
- Native

**Интеграция:**
```bash
npm install react-google-admob
```

```tsx
import { AdMobBanner, AdMobInterstitial, AdMobRewarded } from 'react-google-admob';

// Banner
<AdMobBanner
  adSize="banner"
  adUnitID="ca-app-pub-XXXXXXXXXX/XXXXXXXXXX"
  onAdFailedToLoad={(error) => console.error(error)}
/>

// Interstitial
AdMobInterstitial.setAdUnitID('ca-app-pub-XXXXXXXXXX/XXXXXXXXXX');
AdMobInterstitial.requestAd().then(() => AdMobInterstitial.showAd());

// Rewarded
AdMobRewarded.setAdUnitID('ca-app-pub-XXXXXXXXXX/XXXXXXXXXX');
AdMobRewarded.requestAd().then(() => AdMobRewarded.showAd());
```

**Плюсы:**
- ✅ Оптимизировано для мобильных
- ✅ Высокие доходы
- ✅ Хорошая поддержка PWA

**Минусы:**
- ❌ Нужно зарегистрировать приложение
- ❌ Более сложная интеграция

---

### 3. Media.net

**Описание:**
- Альтернатива AdSense
- Контекстная реклама
- Хорошие доходы

**Плюсы:**
- ✅ Менее строгие правила
- ✅ Хорошая поддержка
- ✅ Контекстная реклама

**Минусы:**
- ❌ Меньше трафика чем AdSense
- ❌ Может быть сложнее настроить

---

### 4. PropellerAds

**Описание:**
- Поп-апы и push-уведомления
- Высокие доходы
- Может быть навязчивым

**Типы:**
- Pop-under
- Push-уведомления
- Banner

**Плюсы:**
- ✅ Высокие доходы
- ✅ Легкая интеграция

**Минусы:**
- ❌ Может раздражать пользователей
- ❌ Может влиять на UX

---

### 5. Ezoic / Mediavine (для больших сайтов)

**Описание:**
- Для сайтов с большим трафиком
- AI-оптимизация размещения
- Высокие доходы

**Требования:**
- Минимум 10,000+ посетителей в месяц
- Качественный контент

**Плюсы:**
- ✅ Максимальные доходы
- ✅ AI-оптимизация

**Минусы:**
- ❌ Высокие требования к трафику
- ❌ Может замедлить сайт

---

## Рекомендуемая стратегия

### Для старта (низкий трафик):
1. **Google AdSense** - для баннерной рекламы
2. **Rewarded ads** - для дополнительного дохода и улучшения UX
3. Минимум interstitials (только при необходимости)

### При росте трафика:
1. Добавить **Media.net** как альтернативу
2. Оптимизировать размещение через A/B тесты
3. Добавить native рекламу

### Для масштабирования:
1. Рассмотреть **Ezoic** или **Mediavine**
2. Кастомные рекламные интеграции
3. Партнерские программы

---

## Техническая реализация

### Структура компонентов

```tsx
// components/AdBanner.tsx
import { useEffect } from 'react';
import { useStore } from '../context/AppContext';

interface AdBannerProps {
  slot: string;
  format?: 'auto' | 'rectangle' | 'horizontal';
  className?: string;
}

export const AdBanner: React.FC<AdBannerProps> = ({ 
  slot, 
  format = 'auto',
  className = '' 
}) => {
  const { user } = useStore();
  const isPremium = user?.isPremium ?? false;

  // Не показывать рекламу премиум пользователям
  if (isPremium) return null;

  useEffect(() => {
    // Инициализация AdSense
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (e) {
      console.error('AdSense initialization error', e);
    }
  }, []);

  return (
    <div className={`ad-container ${className}`}>
      <ins
        className="adsbygoogle"
        style={{ 
          display: 'block',
          minHeight: format === 'horizontal' ? '90px' : '250px'
        }}
        data-ad-client="ca-pub-XXXXXXXXXX"
        data-ad-slot={slot}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </div>
  );
};
```

```tsx
// components/RewardedAdButton.tsx
import { useState } from 'react';
import { useStore } from '../context/AppContext';

interface RewardedAdButtonProps {
  reward: string;
  onRewardEarned: () => void;
  children: React.ReactNode;
}

export const RewardedAdButton: React.FC<RewardedAdButtonProps> = ({
  reward,
  onRewardEarned,
  children
}) => {
  const [loading, setLoading] = useState(false);
  const { user } = useStore();
  const isPremium = user?.isPremium ?? false;

  if (isPremium) return null;

  const handleClick = async () => {
    setLoading(true);
    try {
      // Показываем rewarded рекламу
      const rewardedAd = await loadRewardedAd();
      await rewardedAd.show();
      
      // Награда получена
      onRewardEarned();
    } catch (error) {
      console.error('Rewarded ad error', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <button 
      onClick={handleClick} 
      disabled={loading}
      className="rewarded-ad-button"
    >
      {loading ? 'Loading...' : children}
      <span className="reward-text">{reward}</span>
    </button>
  );
};
```

```tsx
// hooks/useInterstitialAd.ts
import { useRef } from 'react';
import { useStore } from '../context/AppContext';

const AD_COOLDOWN = 5 * 60 * 1000; // 5 минут

export const useInterstitialAd = () => {
  const { user } = useStore();
  const isPremium = user?.isPremium ?? false;
  const lastAdShown = useRef<number>(0);

  const showAd = async (callback?: () => void) => {
    if (isPremium) {
      callback?.();
      return;
    }

    const now = Date.now();
    if (now - lastAdShown.current < AD_COOLDOWN) {
      callback?.();
      return;
    }

    try {
      const interstitialAd = await loadInterstitialAd();
      await interstitialAd.show();
      lastAdShown.current = now;
      callback?.();
    } catch (error) {
      console.error('Interstitial ad error', error);
      callback?.();
    }
  };

  return { showAd };
};
```

### Интеграция в экраны

```tsx
// screens/TasksScreen.tsx
import { AdBanner } from '../components/AdBanner';
import { useInterstitialAd } from '../hooks/useInterstitialAd';

const TasksScreen = () => {
  const { showAd } = useInterstitialAd();

  const handleTaskComplete = async (taskId: string) => {
    // Завершаем задачу
    await completeTask(taskId);
    
    // Показываем рекламу с вероятностью 20%
    if (Math.random() < 0.2) {
      showAd();
    }
  };

  return (
    <div>
      {/* Контент */}
      <TaskList onComplete={handleTaskComplete} />
      
      {/* Баннер внизу */}
      <AdBanner 
        slot="tasks-bottom-banner"
        format="horizontal"
        className="fixed bottom-20 left-0 right-0"
      />
    </div>
  );
};
```

---

## Оптимизация доходов

### A/B тестирование:
1. **Размещение:** Тестировать разные позиции баннеров
2. **Частота:** Тестировать частоту interstitials
3. **Типы:** Тестировать разные типы рекламы
4. **Награды:** Тестировать разные награды для rewarded ads

### Метрики для отслеживания:
1. **eCPM** (effective cost per mille) - доход за 1000 показов
2. **CTR** (click-through rate) - процент кликов
3. **Fill rate** - процент успешных загрузок рекламы
4. **Revenue per user** - доход с пользователя

### Оптимизация:
- Увеличить fill rate через несколько платформ
- Оптимизировать размещение на основе CTR
- Балансировать частоту показа
- Тестировать разные форматы

---

## Политика конфиденциальности

### GDPR / CCPA Compliance:
- Показывать согласие на рекламу (Cookie consent)
- Предоставлять возможность отказаться
- Прозрачность о сборе данных
- Обновить Privacy Policy

### Пример Cookie Consent:
```tsx
const CookieConsent = () => {
  const [accepted, setAccepted] = useState(
    localStorage.getItem('ads-consent') === 'true'
  );

  const handleAccept = () => {
    localStorage.setItem('ads-consent', 'true');
    setAccepted(true);
    // Инициализировать рекламу
  };

  if (accepted) return null;

  return (
    <div className="cookie-consent-banner">
      <p>We use cookies and ads to improve your experience.</p>
      <button onClick={handleAccept}>Accept</button>
      <button onClick={() => {/* Reject */}}>Reject</button>
    </div>
  );
};
```

---

## Рекомендации по UX

### Золотые правила:
1. **Не блокировать функционал** - реклама не должна мешать основным действиям
2. **Прозрачность** - четко маркировать рекламу
3. **Контроль** - давать возможность закрыть/пропустить
4. **Баланс** - не перегружать рекламой
5. **Ценность** - rewarded ads должны давать реальную ценность

### Red flags (чего избегать):
- ❌ Pop-ups при каждом действии
- ❌ Реклама поверх важного контента
- ❌ Невозможность закрыть рекламу
- ❌ Обманчивая реклама (fake close buttons)
- ❌ Автовоспроизведение звука

---

## План внедрения

### Фаза 1 (MVP) - 1 неделя:
1. ✅ Интегрировать Google AdSense
2. ✅ Добавить баннеры внизу экранов
3. ✅ Скрыть рекламу для Premium пользователей
4. ✅ Добавить Cookie consent

### Фаза 2 (Оптимизация) - 2 недели:
1. ✅ Добавить Rewarded ads
2. ✅ Интегрировать Interstitials (осторожно)
3. ✅ A/B тестирование размещения
4. ✅ Мониторинг метрик

### Фаза 3 (Масштабирование) - По мере роста:
1. ✅ Добавить Media.net как альтернативу
2. ✅ Native реклама
3. ✅ Оптимизация на основе данных
4. ✅ Рассмотреть премиум рекламные сети

---

## Ожидаемые доходы

### Примерные показатели (для веб-приложения):
- **eCPM:** $1-5 (зависит от географии и ниши)
- **CTR:** 0.5-2% для баннеров, 5-10% для interstitials
- **Fill rate:** 70-90%

### Расчет для 1000 DAU:
- Показов в день: ~5000 (5 показов на пользователя)
- eCPM: $2
- Доход в день: $10
- Доход в месяц: ~$300

### При росте до 10,000 DAU:
- Доход в месяц: ~$3,000

**Важно:** Это примерные цифры, реальные доходы зависят от многих факторов.

---

## Заключение

Реклама должна быть частью стратегии монетизации, но не главной. Фокус на:
1. **Качественный UX** - реклама не должна мешать
2. **Премиум подписка** - основной источник дохода
3. **Rewarded ads** - дополнительный доход + улучшение UX
4. **Баланс** - не перегружать пользователей рекламой

Рекомендуется начать с минимальной рекламы (только баннеры) и постепенно добавлять другие типы на основе метрик и обратной связи пользователей.
