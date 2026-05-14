-- Инициализация структуры БД "Благотворительный фонд"
-- Соответствует 3NF, включает 6 сущностей

-- ========================================================
-- 1. СОЗДАНИЕ ТАБЛИЦ И ОГРАНИЧЕНИЙ ЦЕЛОСТНОСТИ
-- ========================================================

CREATE TABLE roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    role_id INT NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE campaigns (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    category_id INT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    target_amount NUMERIC(15, 2) NOT NULL CHECK (target_amount > 0),
    collected_amount NUMERIC(15, 2) DEFAULT 0 CHECK (collected_amount >= 0),
    status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active', 'closed', 'paused')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE campaign_images (
    id SERIAL PRIMARY KEY,
    campaign_id INT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    image_url VARCHAR(255) NOT NULL,
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE donations (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id) ON DELETE SET NULL,
    campaign_id INT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    donated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ========================================================
-- 2. ТРИГГЕРЫ (Минимум 2)
-- ========================================================

-- Триггер 1: Обновление суммы собранных средств при добавлении нового пожертвования
CREATE OR REPLACE FUNCTION fn_update_collected_amount()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE campaigns 
    SET collected_amount = collected_amount + NEW.amount
    WHERE id = NEW.campaign_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_after_donation_insert
AFTER INSERT ON donations
FOR EACH ROW EXECUTE FUNCTION fn_update_collected_amount();

-- Триггер 2: Автоматическое изменение статуса кампании на 'closed', если цель достигнута
CREATE OR REPLACE FUNCTION fn_check_campaign_goal()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.collected_amount >= NEW.target_amount THEN
        NEW.status = 'closed';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_before_campaign_update
BEFORE UPDATE ON campaigns
FOR EACH ROW EXECUTE FUNCTION fn_check_campaign_goal();

-- ========================================================
-- 3. ХРАНИМЫЕ ПРОЦЕДУРЫ (Минимум 2)
-- ========================================================

-- Процедура 1: Безопасное проведение пожертвования (Транзакция)
CREATE OR REPLACE PROCEDURE sp_make_donation(p_user_id INT, p_campaign_id INT, p_amount NUMERIC)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO donations (user_id, campaign_id, amount) 
    VALUES (p_user_id, p_campaign_id, p_amount);
    COMMIT;
END;
$$;

-- Процедура 2: Массовое закрытие всех кампаний определенной категории, если они были активны
CREATE OR REPLACE PROCEDURE sp_close_category_campaigns(p_category_id INT)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE campaigns 
    SET status = 'closed' 
    WHERE category_id = p_category_id AND status = 'active';
    COMMIT;
END;
$$;

-- ========================================================
-- 4. ЗАПОЛНЕНИЕ ДАННЫМИ (Минимум 50 записей суммарно)
-- ========================================================

-- Таблица roles (3 записи)
INSERT INTO roles (name) VALUES ('admin'), ('manager'), ('donor');

-- Таблица categories (4 записи)
INSERT INTO categories (name) VALUES ('Медицина'), ('Образование'), ('Экология'), ('Помощь животным');

-- Таблица users (15 записей) - Админ, менеджер и 13 доноров
INSERT INTO users (role_id, full_name, email, password_hash)
SELECT 
    (CASE WHEN i = 1 THEN 1 WHEN i = 2 THEN 2 ELSE 3 END), 
    'Пользователь ' || i, 'user' || i || '@test.com', '$2a$10$mpvKFFAfKzpPg7Md6T85g.SW7Ir.jCz5F1xAQirEetplH8Q5RwST.' 
FROM generate_series(1, 15) AS i;

-- Таблица campaigns (15 записей)
INSERT INTO campaigns (title, description, category_id, target_amount) VALUES
('Лечение порока сердца для Миши', 'Мише 5 лет, у него врожденный порок сердца. Требуется срочная операция в клинике, которая даст ему шанс на полноценную жизнь.', 1, 1500000),
('Современные учебники для детского дома', 'Обновляем библиотеку для 50 детей-сирот в региональном детском доме. Старые книги уже не годятся для учебы и сильно износились.', 2, 50000),
('Очистка берега Байкала', 'Организуем волонтерскую экспедицию для очистки береговой линии. Средства пойдут на инвентарь, питание волонтеров и вывоз мусора.', 3, 120000),
('Корм для приюта "Верный друг"', 'В приюте содержится более 200 собак и кошек. Собранные средства пойдут на закупку сухого корма и медикаментов на зимний период.', 4, 80000),
('Реабилитация после ДТП для Анны', 'Анна попала в тяжелую аварию. Для восстановления способности ходить нужен курс дорогостоящей реабилитации.', 1, 450000),
('Интерактивная доска для сельской школы', 'Собираем средства на покупку мультимедийного оборудования для школы в селе Ивановка, где обучается 120 детей.', 2, 90000),
('Посадка 1000 деревьев в области', 'Проект по восстановлению леса после масштабных пожаров. На собранные деньги будут закуплены саженцы сосны и дуба.', 3, 200000),
('Стерилизация бездомных животных', 'Программа гуманного контроля численности бездомных животных в нашем городе. Каждое пожертвование спасет чьи-то жизни.', 4, 150000),
('Инвалидная коляска для ветерана', 'Ивану Петровичу срочно нужна легкая и маневренная инвалидная коляска. Старая сломалась и не подлежит ремонту.', 1, 65000),
('Курсы программирования для подростков', 'Организация бесплатных курсов IT для детей из малообеспеченных семей. Оплата работы преподавателей и аренды техники.', 2, 300000),
('Переработка пластика в школах', 'Установка контейнеров для раздельного сбора мусора в 10 школах города и проведение обучающих экологических лекций.', 3, 75000),
('Зимние вольеры для спасенных львов', 'В центре реабилитации диких животных находятся два спасенных льва. Им срочно нужны теплые зимние вольеры.', 4, 850000),
('Слуховые аппараты для пенсионеров', 'Покупка современных цифровых слуховых аппаратов для 5 одиноких пенсионеров нашего района.', 1, 250000),
('Спортивная площадка во дворе', 'Строительство уличной площадки с турниками и брусьями для привлечения молодежи к активному спорту на улице.', 2, 400000),
('Спасение редких видов птиц', 'Поддержка орнитологического заповедника, занимающегося разведением и выпуском в природу краснокнижных птиц.', 4, 180000);

-- Таблица campaign_images (15 записей)
INSERT INTO campaign_images (campaign_id, image_url)
SELECT i, '/uploads/camp_' || i || '_main.jpg'
FROM generate_series(1, 15) AS i;

-- Таблица donations (30 записей) - Суммарно будет более 80 записей в БД
INSERT INTO donations (user_id, campaign_id, amount)
SELECT (i % 15) + 1, (i % 15) + 1, (i * 100)
FROM generate_series(1, 30) AS i;