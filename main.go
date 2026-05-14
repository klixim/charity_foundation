package main

import (
	"database/sql"
	"log"

	"github.com/gin-gonic/gin"
	_ "github.com/lib/pq"
)

var DB *sql.DB

func initDB() {
	var err error
	// В реальности пароли и хосты выносятся в .env
	connStr := "host=localhost port=5436 user=postgres password=14231423 dbname=charity_db sslmode=disable"
	DB, err = sql.Open("postgres", connStr)
	if err != nil {
		log.Fatalf("Ошибка подключения к БД: %v", err)
	}
	if err = DB.Ping(); err != nil {
		log.Fatalf("БД недоступна: %v", err)
	}
}

func main() {
	initDB()
	defer DB.Close()

	r := gin.Default()

	// Раздача статики и интерфейса
	r.Static("/uploads", "./uploads")
	r.Static("/static", "./static")
	r.LoadHTMLFiles("index.html")
	r.GET("/", func(c *gin.Context) {
		c.HTML(200, "index.html", nil)
	})

	api := r.Group("/api")
	{
		api.POST("/login", LoginHandler)
		api.GET("/campaigns", GetCampaignsHandler) // Поиск, фильтрация, сортировка доступны всем

		// Защищенные роуты (Требуют авторизации)
		authGroup := api.Group("/")
		authGroup.Use(AuthMiddleware())
		authGroup.POST("/campaigns", RoleMiddleware("admin", "manager"), CreateCampaignHandler)
		authGroup.PUT("/campaigns/:id", RoleMiddleware("admin", "manager"), UpdateCampaignHandler)
		authGroup.POST("/campaigns/:id/image", RoleMiddleware("admin", "manager"), UploadImageHandler)
		authGroup.POST("/donations", MakeDonationHandler)
		authGroup.GET("/campaigns/:id/export/txt", RoleMiddleware("admin", "manager"), ExportCampaignTxtHandler)
		authGroup.GET("/campaigns/:id/export/json", RoleMiddleware("admin", "manager"), ExportCampaignJsonHandler)
		authGroup.GET("/reports/export", RoleMiddleware("admin"), GenerateReportHandler)
	}

	r.Run(":8080")
}
