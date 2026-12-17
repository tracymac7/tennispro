import uvicorn

if __name__ == "__main__":
    uvicorn.run("coach.server:app", host="127.0.0.1", port=8080, workers=1, access_log=False)
