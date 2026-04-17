import express from 'express';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '@repo/backend-common/config';
import { middleware } from './middleware';
import {CreateUserSchema, SignInSchema, CreateRoomSchema} from '@repo/common/types';
import { prismaClient } from '@repo/db/client';

const app = express();
app.use(express.json());

app.post('/signup', async (req, res)=>{

    const parsedData=CreateUserSchema.safeParse(req.body);
    // console.log(parsedData);

    if(!parsedData.success){
        res.json({
            message: "Invalid inputs",
        });
        return;
    }

    try {
        const user= await prismaClient.user.create({
            data: {
                email: parsedData.data.username,
                password: parsedData.data.password,
                name: parsedData.data.name
            }
        });
    
        res.json({
            userId: user.id
        });
    } catch (error) {
        res.status(411).json({
            message: "Error in Creating a user"
        });
    }
})

app.post('/signin', async (req, res)=>{

    const parsedData=SignInSchema.safeParse(req.body);
    if(!parsedData.success){
        res.json({
            message: "Invalid inputs",
        });
        return;
    }

    const user=await prismaClient.user.findFirst({
        where: {
            email: parsedData.data.username,
            password: parsedData.data.password
        }
    });

    if(!user){
        res.status(403).json({
            message: "Invalid credentials"
        });
    }

    const token=jwt.sign({
        userId: user?.id
    }, JWT_SECRET);

    res.json({token});
})

app.post('/room', middleware, async (req, res)=>{

    const parsedData=CreateRoomSchema.safeParse(req.body);
    if(!parsedData.success){
        res.json({
            message: "Invalid inputs"
        });
        return;
    }

    const userId=req.userId;

    if (!userId) {
        res.status(403).json({
            message: "Unauthorized"
        });
        return;
    }

    try {
        const room=await prismaClient.room.create({
            data: {
                slug: parsedData.data.name,
                adminId: userId
            }
        });
    
        res.json({
            roomId: room.id
        })
    } catch (error) {
        res.status(411).json({
            message: "Error in Creating a room"
        });
    }
})

app.listen(3001);

// eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiI0YzYzMjJiNy04MDA2LTQ0MWEtOWE5ZS01YTE2NDg4ODE0MmIiLCJpYXQiOjE3NzY0NDA3Nzd9.-fUiHCWrbz9ysNfqOtqG400ZwWBGgdtmBff5OToKGAU