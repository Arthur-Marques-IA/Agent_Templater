import uvicorn
from dotenv import load_dotenv

load_dotenv()

def main():
    print("🚀 Iniciando Agent Templater - Servidor Web & Studio UI...")
    print("Acesse no navegador: http://localhost:8000")
    uvicorn.run("api.main:app", host="0.0.0.0", port=8000, reload=True)

if __name__ == "__main__":
    main()
