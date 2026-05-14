package main

import (
	"encoding/csv"
	"fmt"
	"log"
	"net/http"
	"path/filepath"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

// Структуры для парсинга JSON
type LoginInput struct {
	Email    string `json:"email"`
	Password string `json:"password"` // В реальности хэшируем через bcrypt
}

type CampaignInput struct {
	Title        string  `json:"title"`
	Description  string  `json:"description"`
	CategoryID   int     `json:"category_id"`
	TargetAmount float64 `json:"target_amount"`
}

type DonationInput struct {
	CampaignID int     `json:"campaign_id"`
	Amount     float64 `json:"amount"`
}

func LoginHandler(c *gin.Context) {
	var input LoginInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var id int
	var role string
	var hash string
	err := DB.QueryRow("SELECT users.id, roles.name, users.password_hash FROM roles INNER JOIN users ON users.role_id = roles.id WHERE email = $1", input.Email).Scan(&id, &role, &hash)
	if err != nil {
		log.Printf("Ошибка входа (пользователь не найден): %s, %v", input.Email, err)
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Неверный логин или пароль"})
		return
	}
	if err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(input.Password)); err != nil {
		log.Printf("Ошибка входа (неверный пароль для %s): %v", input.Email, err)
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Неверный логин или пароль"})
		return
	}

	token, _ := GenerateToken(id, role)
	c.JSON(http.StatusOK, gin.H{"token": token, "role": role})
}

// GetCampaignsHandler реализует Поиск, Фильтрацию и Сортировку
func GetCampaignsHandler(c *gin.Context) {
	search := c.Query("search")
	status := c.Query("status")
	sortBy := c.DefaultQuery("sort_by", "created_at")
	order := c.DefaultQuery("order", "DESC")

	query := "SELECT id, title, COALESCE(description, ''), target_amount, collected_amount, status FROM campaigns WHERE 1=1"
	var args []interface{}
	argId := 1

	// Реализация поиска
	if search != "" {
		query += fmt.Sprintf(" AND title ILIKE $%d", argId)
		args = append(args, "%"+search+"%")
		argId++
	}

	// Реализация фильтрации
	if status != "" {
		query += fmt.Sprintf(" AND status = $%d", argId)
		args = append(args, status)
		argId++
	}

	// Реализация сортировки (простейшая защита от инъекций)
	if sortBy == "target_amount" || sortBy == "collected_amount" {
		query += fmt.Sprintf(" ORDER BY %s %s", sortBy, order)
	} else {
		query += fmt.Sprintf(" ORDER BY created_at %s", order)
	}

	rows, err := DB.Query(query, args...)
	if err != nil {
		c.JSON(500, gin.H{"error": "Ошибка выполнения запроса"})
		return
	}
	defer rows.Close()

	var result []map[string]interface{}
	for rows.Next() {
		var id int
		var title, desc, currentStatus string
		var tAmount, cAmount float64
		rows.Scan(&id, &title, &desc, &tAmount, &cAmount, &currentStatus)
		result = append(result, map[string]interface{}{
			"id": id, "title": title, "description": desc, "target_amount": tAmount, "collected_amount": cAmount, "status": currentStatus,
		})
	}
	c.JSON(200, result)
}

func CreateCampaignHandler(c *gin.Context) {
	var input CampaignInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(400, gin.H{"error": "Неверные данные"})
		return
	}

	var newID int
	err := DB.QueryRow("INSERT INTO campaigns (title, description, category_id, target_amount) VALUES ($1, $2, $3, $4) RETURNING id",
		input.Title, input.Description, input.CategoryID, input.TargetAmount).Scan(&newID)

	if err != nil {
		c.JSON(500, gin.H{"error": "Ошибка сохранения в БД"})
		return
	}
	c.JSON(200, gin.H{"message": "Кампания успешно создана", "id": newID})
}

func UpdateCampaignHandler(c *gin.Context) {
	id := c.Param("id")
	var input CampaignInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(400, gin.H{"error": "Неверные данные"})
		return
	}

	_, err := DB.Exec("UPDATE campaigns SET title = $1, description = $2, target_amount = $3 WHERE id = $4",
		input.Title, input.Description, input.TargetAmount, id)
	if err != nil {
		c.JSON(500, gin.H{"error": "Ошибка обновления сбора"})
		return
	}
	c.JSON(200, gin.H{"message": "Кампания обновлена"})
}

func MakeDonationHandler(c *gin.Context) {
	var input DonationInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(400, gin.H{"error": "Неверные данные"})
		return
	}

	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(401, gin.H{"error": "Пользователь не найден в сессии"})
		return
	}

	// Вызываем хранимую процедуру из БД (которая также триггерит обновление суммы)
	_, err := DB.Exec("CALL sp_make_donation($1, $2, $3)", userID.(int), input.CampaignID, input.Amount)
	if err != nil {
		c.JSON(500, gin.H{"error": "Не удалось совершить пожертвование"})
		return
	}
	c.JSON(200, gin.H{"message": "Пожертвование успешно совершено!"})
}

func UploadImageHandler(c *gin.Context) {
	campaignID := c.Param("id")
	file, err := c.FormFile("image")
	if err != nil {
		c.JSON(400, gin.H{"error": "Файл не найден"})
		return
	}

	filename := filepath.Base(file.Filename)
	savePath := fmt.Sprintf("./uploads/camp_%s_%s", campaignID, filename)

	if err := c.SaveUploadedFile(file, savePath); err != nil {
		c.JSON(500, gin.H{"error": "Не удалось сохранить файл"})
		return
	}
	c.JSON(200, gin.H{"message": "Файл загружен", "url": savePath})
}

// Экспорт конкретного сбора в TXT
func ExportCampaignTxtHandler(c *gin.Context) {
	id := c.Param("id")
	var title, desc string
	var tAmount, cAmount float64
	err := DB.QueryRow("SELECT title, description, target_amount, collected_amount FROM campaigns WHERE id = $1", id).Scan(&title, &desc, &tAmount, &cAmount)
	if err != nil {
		c.JSON(404, gin.H{"error": "Кампания не найдена"})
		return
	}

	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=campaign_%s.txt", id))
	c.Header("Content-Type", "text/plain; charset=utf-8")

	report := fmt.Sprintf("ОТЧЕТ ПО СБОРУ СРЕДСТВ (ID: %s)\n", id)
	report += "========================================\n"
	report += fmt.Sprintf("Название: %s\n", title)
	report += fmt.Sprintf("Описание: %s\n", desc)
	report += fmt.Sprintf("Цель сбора: %.2f руб.\n", tAmount)
	report += fmt.Sprintf("Собрано: %.2f руб.\n", cAmount)
	report += "========================================\n"

	c.String(200, report)
}

// Экспорт конкретного сбора в JSON
func ExportCampaignJsonHandler(c *gin.Context) {
	id := c.Param("id")
	var title, desc string
	var tAmount, cAmount float64
	err := DB.QueryRow("SELECT title, description, target_amount, collected_amount FROM campaigns WHERE id = $1", id).Scan(&title, &desc, &tAmount, &cAmount)
	if err != nil {
		c.JSON(404, gin.H{"error": "Кампания не найдена"})
		return
	}

	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=campaign_%s.json", id))
	c.JSON(200, gin.H{
		"id":               id,
		"title":            title,
		"description":      desc,
		"target_amount":    tAmount,
		"collected_amount": cAmount,
	})
}

// GenerateReportHandler - выгрузка отчета (CSV для совместимости)
func GenerateReportHandler(c *gin.Context) {
	c.Header("Content-Disposition", "attachment; filename=report.csv")
	c.Header("Content-Type", "text/csv")

	writer := csv.NewWriter(c.Writer)
	writer.Write([]string{"ID", "Название", "Собрано", "Цель", "Статус"})

	// Здесь должен быть запрос в БД для выгрузки. Демонстрационная запись:
	writer.Write([]string{"1", "Сбор на лечение", "5000", "10000", "active"})

	writer.Flush()
}
