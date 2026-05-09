const express = require('express')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const app = express()
app.use(express.json())
const cors = require('cors')
app.use(cors())
require('dotenv').config({ path: __dirname + '/.env' })

const path = require('path')
const {open} = require('sqlite')
const sqlite3 = require('sqlite3')
const { request } = require('http')

const dbPath = path.join(__dirname,'devconnect.db')
let db = null ;

const initializeDBAndSever = async ()=>{

    try{
        db = await open({
            filename : dbPath,
            driver:sqlite3.Database
        })

        console.log("DB Connected")

    await db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        email TEXT,
        password TEXT,
        image_url TEXT,
        bio TEXT
      )
    `)

    console.log("created a table")

   await db.exec(`
  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    title TEXT,
    content TEXT,
    tag TEXT,
    image_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`)

console.log("created post table")

await db.exec(`
  CREATE TABLE IF NOT EXISTS comments (
  comment_id INTEGER PRIMARY KEY AUTOINCREMENT,
  commented_by INTEGER,
  post_id INTEGER,
  comment TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (commented_by) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
);`)

console.log("comment tabel create")

await db.exec(`
  CREATE TABLE IF NOT EXISTS likes (
  likes_id INTEGER PRIMARY KEY AUTOINCREMENT,
  liked_by INTEGER,
  post_id INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (liked_by) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  UNIQUE(liked_by, post_id)
);`)

console.log("likes tabel created")

await db.exec(`
  CREATE TABLE IF NOT EXISTS savedposts (
  saved_id INTEGER PRIMARY KEY AUTOINCREMENT,
  saved_post_id INTEGER,
  saved_user_id INTEGER,
  FOREIGN KEY (saved_post_id) REFERENCES posts(id) ON DELETE CASCADE,
  FOREIGN KEY (saved_user_id) REFERENCES users(id) ON DELETE CASCADE
  )
  `);

    const PORT = process.env.PORT || 3000

    app.listen(PORT, () => {
     console.log(`Running server at port ${PORT}`)
     })
    } catch(e){
        console.log(`DB Error: ${e.message}`)
        process.exit(1)
    }
}

initializeDBAndSever()


//API for Registertion

app.post('/devconnect/register',async (request,response)=>{
  const {name,email,password} = request.body

  //check is mail exists

  const isexists = `
  SELECT * FROM users WHERE email = ?
  `
  const isusermailavailable = await db.get(isexists,[email])

  if(isusermailavailable){
    return response.status(400).send("email already exists")
  }

  const hashedpassword = await bcrypt.hash(password,10)

  const query  = `
  INSERT INTO users (name , email , password)
    VALUES (? , ? ,?)
  `
   await db.run(query,[name,email,hashedpassword])

  response.send("registerd successfully")

})

//API for Login 

app.post('/devconnect/login',async(request,response)=>{

  const {email,password} = request.body

  //checking is email exists 

  const isusermailexists = `
  SELECT * FROM users WHERE email = ?
  `
  const isavailable = await db.get(isusermailexists,[email])

  if(!isavailable){
    return response.status(401).json({error:"Please enter the credentials"})
  }

  const verifyuserpassword = await bcrypt.compare(password,isavailable.password)

  if(!verifyuserpassword){
    return response.status(401).json({error:"invalid password or email"})
  }

  const payload = {
    userId : isavailable.id,
    email : email
  }

  const token = jwt.sign(payload,"MY_SCRETE_KEY")

  response.send({
    message : "login successful",
    id : isavailable.id,
    token: token
  })

})

// //middleware 

const authenticateToken = (request,response,next) =>{

  const authenticateHeader = request.headers['authorization']

  if(!authenticateHeader){
    return response.status(401).send("Token Is Missing")
  }

  const jwtToken = authenticateHeader.split(" ")[1]

  jwt.verify(jwtToken,"MY_SCRETE_KEY",(error,payload)=>{
    if(error){
      return response.status(401).send("Invalid Token")
    }
    request.user = payload
    next()
  })

}

//API for GET profile

app.get('/devconnect/profile',authenticateToken, async(request,response)=>{
  const {userId} = request.user

  const getProfile = `
    SELECT id, name, email,image_url,bio FROM users WHERE id = ?
  `
  const profile = await db.get(getProfile,[userId])

  if (!profile) {
  return response.status(404).send({ error: "User not found" })
}

    response.send(profile)

})

//API for updating profile

app.put("/devconnect/profileupdate",authenticateToken,async(request,response)=>{
  const {userId}=request.user
  const {name,email,bio,imgUrl}=request.body

   const getProfile = `
    SELECT * FROM users WHERE id = ?
  `
  const profile = await db.get(getProfile,[userId])

  if (!profile) {
  return response.status(404).send({ error: "User not found" })
}

const updateprofile = `
UPDATE users
SET name = ?,email = ?,bio = ?,image_url =?
WHERE users.id = ?
`
await db.run(updateprofile,[name,email,bio,imgUrl,userId])

response.send({ message: "Profile updated successfully" })

})

//API for create post

app.post("/devconnect/create-post",authenticateToken,async (request,response)=>{

  const {title,content,tag,image_url} = request.body
  const {userId}=request.user

  const insertpost = `
    INSERT INTO posts(
    user_id,title,content,tag,image_url)
    VALUES (?,?,?,?,?)
  `
  const result = await db.run(insertpost,[userId,title,content,tag,image_url])
  const PostId = result.lastID

  response.send({
    message:"Post updated successfully",
    id:PostId
  })

})

//API for DELETE POST

app.delete("/devconnect/posts/:id",authenticateToken,async(request,response)=>{

  const {id} = request.params 
  const {userId} = request.user

  //checking post available 
  const ispostin = `
  SELECT * FROM posts WHERE id = ?
  `

  const post = await db.get(ispostin,[id])

  if(!post){
    return response.status(404).send("no user  found")
  }
//checking the user
  if (post.user_id !== userId){
    return response.status(403).send("you do not have access to delete this post")
  }

  const deletingpost = `
  DELETE  FROM posts WHERE id = ?
  `
  await db.run(deletingpost,[id])

  response.send("DELETED THE POST")

})

//API for add Comment  

app.post("/devconnect/:postId/comment",authenticateToken,async(request,response)=>{
  const {postId}=request.params
  const{ comment } = request.body
  const{ userId } = request.user
  const addCommentitpost = `
  INSERT INTO comments(commented_by,post_id,comment)
  VALUES (?,?,?) 
  `
   await db.run(addCommentitpost,[userId,postId,comment])

  response.send("comment added")

})

//API for Delete Post comment

app.delete("/devconnect/commentdelete/:commentId/post/:postId",authenticateToken,async(request,response)=>{

  const{ userId } =request.user 
  const {commentId,postId}= request.params 

  const deletecomment =  `
  DELETE FROM comments
  WHERE comments.comment_id = ? AND comments.commented_by = ? AND comments.post_id = ?;
  `
  const result = await db.run(deletecomment,[commentId,userId,postId])

  if(result.changes === 0){
    return response.status(403).send("something went wrong")
  }

  response.send("comment deleted")

})



//API GET particular POST 

app.get("/devconnect/posts/:postId",authenticateToken, async(request,response)=>{
  const {postId} = request.params
   // Get post
  const postQuery = `
    SELECT
     posts.id,
     posts.user_id,
     posts.title,
     posts.content,
     posts.tag,
     posts.image_url,
     posts.created_at,
     users.name
     
    FROM posts INNER JOIN users ON posts.user_id = users.id
     WHERE posts.id = ?
  `
  const post = await db.get(postQuery, [postId])

  // Get comments
  const commentsQuery = `
    SELECT comments.comment_id, comments.comment,comments.post_id,comments.created_at AS date,comments.commented_by, users.name,users.image_url
    FROM comments 
    INNER JOIN users ON comments.commented_by = users.id
    WHERE comments.post_id = ?
    ORDER BY date DESC;
  `
  const comments = await db.all(commentsQuery, [postId])

  const likesquery = `
  SELECT
    COUNT(DISTINCT likes.likes_id) AS likesCount
  FROM 
    posts INNER JOIN likes ON posts.id = likes.post_id
  WHERE likes.post_id = ?
  GROUP BY posts.id
  `
  const likes = await db.all(likesquery,[postId])

  response.send({
    ...post,
    comments,
    likes
  })
})

//API for GET user posts 

app.get("/devconnect/usersposts",authenticateToken, async(request,response)=>{
  const {userId} = request.user
   // Get post
   const query = `
    SELECT 
      posts.id,
      posts.title,
      posts.tag,
      posts.content,
      posts.created_at,
      posts.image_url,
      users.name,
      posts.user_id,
      COUNT(DISTINCT comments.comment_id) AS commentsCount,
      COUNT(DISTINCT likes.likes_id) AS likesCount
    FROM posts
    INNER JOIN users ON posts.user_id = users.id
    LEFT JOIN comments ON posts.id = comments.post_id
    LEFT JOIN likes ON posts.id = likes.post_id
    WHERE posts.user_id = ?
    GROUP BY posts.id
    ORDER BY posts.id DESC
  `

  const posts = await db.all(query,[userId])
  const likedusers = `
  SELECT
  liked_by AS likeby,
  post_id AS postId
  FROM
  likes
  `
  const likesusers = await db.all(likedusers)
  response.send({posts,likesusers})
})

//API for ADD like to post 

app.post("/devconnect/:postId/like",authenticateToken,async(request,response)=>{
  const{postId}=request.params 
  const {userId} = request.user
  // check userlikedorNot 
  const checking = `
  SELECT
  *
  FROM likes 
  WHERE likes.liked_by = ? AND likes.post_id = ?;
  `
  const exists = await db.get(checking,[userId,postId])

  if(!exists){
    const addliketopost = `
    INSERT INTO likes(liked_by,post_id)
    VALUES (?,?)
    `
  await db.run(addliketopost,[userId,postId])
  return response.json({message:true})

  }else{
    const deleteLike = `
    DELETE FROM likes WHERE likes.liked_by = ? AND likes.post_id = ?;
    `
    await db.run(deleteLike,[userId,postId])
    return response.json({message:false})
  }

})

//API for check likedposts 

app.get("/devconnect/isliked/:postId",authenticateToken,async(request,response)=>{
    const{postId}=request.params 
    const{userId}=request.user

    const checkispostliked=`
    SELECT
    *
    FROM likes 
    WHERE likes.liked_by = ? AND likes.post_id = ?
    `
  const result = await db.get(checkispostliked,[userId,postId])

  if(result){
    return response.status(200).json({message:true})
  }
  response.status(200).json({message:false})
})

//API for GET ALL POSTS

app.get("/devconnect/posts",authenticateToken,async(request,response)=>{
  const query = `
    SELECT 
      posts.id,
      posts.title,
      posts.tag,
      posts.content,
      posts.created_at,
      posts.image_url,
      users.name,
      posts.user_id,
      COUNT(DISTINCT comments.comment_id) AS commentsCount,
      COUNT(DISTINCT likes.likes_id) AS likesCount
    FROM posts
    INNER JOIN users ON posts.user_id = users.id
    LEFT JOIN comments ON posts.id = comments.post_id
    LEFT JOIN likes ON posts.id = likes.post_id
    GROUP BY posts.id
    ORDER BY posts.id DESC
  `

  const posts = await db.all(query)
  const likedusers = `
  SELECT
  liked_by AS likeby,
  post_id AS postId
  FROM
  likes
  `
  const likesusers = await db.all(likedusers)
  response.send({posts,likesusers})
})

//API for Update post 

app.put("/devconnect/updatepost/:postId",authenticateToken,async(request,response)=>{

  const {userId}=request.user 
  const {postId}=request.params
  const {title,tag,content,imgUrl}=request.body 

  //checking the post is exist 

  const isexists = `
  SELECT 
  *
  FROM posts 
  WHERE posts.id = ? AND posts.user_id = ?;
  `
  const isexistresult = await db.get(isexists,[postId,userId])

  if(!isexistresult){
    return response.status(404).send("post or user invalid")
  }

  // updating

  const updatePost = `
  UPDATE posts 
  SET title = ? , tag = ? ,content = ? , image_url = ?
  WHERE posts.id = ? AND posts.user_id = ?
  `
  await db.run(updatePost,[title,tag,content,imgUrl,postId,userId])

  response.status(200).send("updated post")

})

//API for saveposts 

app.post("/devconnect/saveposts/:postId",authenticateToken,async(request,response)=>{

  const {postId}=request.params
  const {userId}=request.user 
  //check is post saved or not

  const checksavedpost = `
  SELECT
  *
  FROM savedposts
  WHERE saved_post_id = ? AND saved_user_id = ?
  `
  const savedresult = await db.get(checksavedpost,[postId,userId])

  if(savedresult){
    const deletesave = `
    DELETE FROM savedposts
     WHERE saved_post_id = ? AND saved_user_id = ?
    `
    await db.run(deletesave,[postId,userId])

    return response.status(200).json({message:"post unsaved"})
  }

  const savethepost = `
  INSERT INTO savedposts(saved_post_id , saved_user_id)
  VALUES( ?,?)
  `
  await db.run(savethepost,[postId,userId])

  response.status(200).json({message:'post saved successfuly'})

})

//API for check savedposts 

app.get("/devconnect/issaved/:postId",authenticateToken,async(request,response)=>{
const {postId}=request.params 
const {userId}=request.user 

  const checksavedpost = `
  SELECT
  *
  FROM savedposts
  WHERE saved_post_id = ? AND saved_user_id = ?
  `
  const savedresult = await db.get(checksavedpost,[postId,userId])

  if(savedresult){
    return response.status(200).json({message:true})
  }
  response.status(200).json({message:false})

})

// API for get saved posts 

app.get("/devconnect/savedposts",authenticateToken,async(request,response)=>{
const {userId}=request.user 

 const query = `
    SELECT 
      posts.id,
      posts.title,
      posts.tag,
      posts.content,
      posts.created_at,
      posts.image_url,
      users.name,
      posts.user_id,
      COUNT(DISTINCT comments.comment_id) AS commentsCount,
      COUNT(DISTINCT likes.likes_id) AS likesCount
    FROM posts
    INNER JOIN users ON posts.user_id = users.id
    LEFT JOIN comments ON posts.id = comments.post_id
    LEFT JOIN likes ON posts.id = likes.post_id
    INNER JOIN savedposts ON posts.id = savedposts.saved_post_id
    WHERE savedposts.saved_user_id = ?
    GROUP BY posts.id
    ORDER BY posts.id DESC
  `

  const posts = await db.all(query,[userId])

  const likedusers = `
  SELECT
  liked_by AS likeby,
  post_id AS postId
  FROM
  likes
  `

  const likesusers = await db.all(likedusers)
  response.send({posts,likesusers})


})


